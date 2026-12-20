import test from "node:test";
import assert from "node:assert/strict";
import { runAllMind } from "./all-mind.js";

function model(index, provider = "openrouter") {
  return {
    id: provider === "groq" ? `groq:model-${index}` : `provider/model-${index}:free`,
    upstreamId: provider === "groq" ? `model-${index}` : undefined,
    provider,
    name: `Model ${index}`,
  };
}

async function collect(generator) {
  const events = [];
  for await (const event of generator) events.push(event);
  return events;
}

test("runs both passes for dynamic configurations of one, two, three, and five-plus models", async () => {
  for (const count of [1, 2, 3, 7, 14]) {
    const models = Array.from({ length: count }, (_, index) => model(index));
    const calls = [];
    const events = await collect(runAllMind({
      models,
      messages: [{ role: "user", content: "Explain this." }],
      systemPrompt: "Base prompt",
      invokeModel: async ({ model: candidate, stage }) => {
        calls.push([candidate.id, stage]);
        return `${stage} answer from ${candidate.name}`;
      },
    }));

    assert.equal(calls.filter(([, stage]) => stage === "independent").length, count);
    assert.equal(calls.filter(([, stage]) => stage === "critique_revision").length, count);
    assert.equal(calls.filter(([, stage]) => stage === "synthesis").length, 1);
    assert.equal(events.find((event) => event.type === "start").models.length, count);
    assert.equal(events.filter((event) => event.type === "model_status" && event.status === "pass2").length, count);
    const result = events.find((event) => event.type === "result");
    assert.equal(result.participating.length, count);
    assert.equal(result.failed.length, 0);
  }
});

test("streams each model's completion as soon as it arrives, before slower peers", async () => {
  const models = [model(1), model(2)];
  const controller = new AbortController();
  const iterator = runAllMind({
    models,
    messages: [{ role: "user", content: "Question" }],
    systemPrompt: "Base",
    signal: controller.signal,
    invokeModel: ({ model: candidate, signal }) => {
      if (candidate.id === models[0].id) return Promise.resolve("fast answer");
      return new Promise((resolve, reject) => {
        if (signal.aborted) return reject(signal.reason);
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      });
    },
  });
  assert.equal((await iterator.next()).value.type, "start");
  await iterator.next();
  await iterator.next();
  const fastProgress = await iterator.next();
  assert.equal(fastProgress.value.id, models[0].id);
  assert.equal(fastProgress.value.status, "pass1_complete");
  controller.abort(new DOMException("Test complete", "AbortError"));
  await assert.rejects(iterator.next(), { name: "AbortError" });
});

test("fans out concurrently while limiting bursts without excluding discovered models", async () => {
  const models = Array.from({ length: 12 }, (_, index) => model(index));
  let active = 0;
  let maxActive = 0;
  const events = await collect(runAllMind({
    models,
    messages: [{ role: "user", content: "Question" }],
    systemPrompt: "Base",
    invokeModel: async ({ stage }) => {
      if (stage === "independent") {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await new Promise((resolve) => setTimeout(resolve, 2));
        active -= 1;
      }
      return "Completed answer";
    },
  }));
  assert.ok(maxActive > 1, "provider requests should overlap");
  assert.ok(maxActive <= 2, "concurrent bursts should stay bounded");
  const firstPassStatusEvents = events.filter((event) => event.type === "model_status" && ["pass1", "pass1_complete", "failed"].includes(event.status));
  const firstCompletedIndex = firstPassStatusEvents.findIndex((event) => ["pass1_complete", "failed"].includes(event.status));
  assert.equal(firstPassStatusEvents.slice(0, firstCompletedIndex).filter((event) => event.status === "pass1").length, 2, "queued models should remain waiting, not appear active");
  assert.equal(events.find((event) => event.type === "start").models.length, 12);
  assert.equal(events.find((event) => event.type === "result").participating.length, 12);
});

test("reports independent and revision failures honestly and synthesizes only complete chains", async () => {
  const models = [model(1), model(2), model(3)];
  let synthesisInput = "";
  const events = await collect(runAllMind({
    models,
    messages: [{ role: "user", content: "Question" }],
    systemPrompt: "Base",
    invokeModel: async ({ model: candidate, stage, messages }) => {
      if (stage === "synthesis") synthesisInput = messages.at(-1).content;
      if (candidate.id === models[0].id && stage === "independent") {
        const error = new Error("rate limit");
        error.status = 429;
        throw error;
      }
      if (candidate.id === models[1].id && stage === "critique_revision") throw new Error("unavailable");
      return `${stage} result from ${candidate.name}`;
    },
  }));
  const result = events.find((event) => event.type === "result");
  assert.deepEqual(result.participating.map((item) => item.id), [models[2].id]);
  assert.deepEqual(new Set(result.failed.map((item) => item.id)), new Set([models[0].id, models[1].id]));
  assert.ok(events.some((event) => event.type === "model_status" && event.id === models[0].id && event.status === "failed" && event.detail.includes("429")));
  assert.ok(events.some((event) => event.type === "model_status" && event.id === models[1].id && event.status === "failed"));
  assert.match(synthesisInput, /1 of 3 discovered model chains completed both passes/);
  assert.match(synthesisInput, /Model 1/);
  assert.match(synthesisInput, /Model 2/);
});

test("does not fabricate a synthesis when all providers rate-limit", async () => {
  const models = [model(1), model(2), model(3)];
  const events = await collect(runAllMind({
    models,
    messages: [{ role: "user", content: "Question" }],
    systemPrompt: "Base",
    invokeModel: async () => {
      const error = new Error("rate limit");
      error.status = 429;
      throw error;
    },
  }));
  assert.equal(events.some((event) => event.type === "result"), false);
  assert.equal(events.some((event) => event.type === "synthesis_status"), false);
  assert.match(events.find((event) => event.type === "error").message, /No models completed/);
});

test("returns an explicitly partial synthesis from real independent answers when every revision fails", async () => {
  const models = [model(1), model(2)];
  let synthesisPrompt = "";
  let synthesisInput = "";
  const events = await collect(runAllMind({
    models,
    messages: [{ role: "user", content: "Question" }],
    systemPrompt: "Base",
    invokeModel: async ({ model: candidate, stage, systemPrompt, messages }) => {
      if (stage === "independent") return `Actual independent response from ${candidate.name}`;
      if (stage === "critique_revision") throw new Error("provider unavailable");
      synthesisPrompt = systemPrompt;
      synthesisInput = messages.at(-1).content;
      return "Cautious answer synthesized from the available independent responses.";
    },
  }));
  const result = events.find((event) => event.type === "result");
  assert.equal(result.partial, true);
  assert.equal(result.participating.length, 0);
  assert.equal(result.failed.length, 2);
  assert.match(result.answer, /Cautious answer/);
  assert.match(synthesisPrompt, /No peer critique or revision completed/);
  assert.match(synthesisInput, /PARTIAL synthesis, not consensus/);
  assert.match(synthesisInput, /Actual independent response from Model 1/);
  assert.ok(events.some((event) => event.type === "synthesis_status" && event.status === "partial"));
});

test("fails over synthesis once to another completed model after a transient network error", async () => {
  const models = [model(1), model(2)];
  const synthesisCalls = [];
  const events = await collect(runAllMind({
    models,
    messages: [{ role: "user", content: "Question" }],
    systemPrompt: "Base",
    invokeModel: async ({ model: candidate, stage }) => {
      if (stage === "synthesis") {
        synthesisCalls.push(candidate.id);
        if (synthesisCalls.length === 1) throw new TypeError("fetch failed: network error");
        return "Recovered synthesis.";
      }
      return `${stage} output from ${candidate.name}`;
    },
  }));
  assert.equal(synthesisCalls.length, 2);
  assert.notEqual(synthesisCalls[0], synthesisCalls[1]);
  assert.equal(events.find((event) => event.type === "result").answer, "Recovered synthesis.");
  assert.ok(events.some((event) => event.type === "synthesis_status" && event.status === "running" && event.detail?.includes("transient network failure")));
});

test("does not fan out extra synthesis calls on a rate limit", async () => {
  const models = [model(1), model(2)];
  let synthesisCalls = 0;
  const events = await collect(runAllMind({
    models,
    messages: [{ role: "user", content: "Question" }],
    systemPrompt: "Base",
    invokeModel: async ({ stage }) => {
      if (stage === "synthesis") {
        synthesisCalls += 1;
        const error = new Error("provider rate limit");
        error.status = 429;
        throw error;
      }
      return "Stage output.";
    },
  }));
  assert.equal(synthesisCalls, 1);
  assert.ok(events.some((event) => event.type === "synthesis_status" && event.status === "failed" && /429/.test(event.detail)));
});

test("keeps conflicting revisions visible to the synthesis coordinator", async () => {
  const models = [model(1), model(2)];
  let synthesisInput = "";
  const critiquePrompts = new Map();
  const events = await collect(runAllMind({
    models,
    messages: [{ role: "user", content: "Which claim is correct?" }],
    systemPrompt: "Base",
    invokeModel: async ({ model: candidate, stage, messages, systemPrompt }) => {
      if (stage === "independent") return candidate.id === models[0].id
        ? "Initial evidence favors 14."
        : "Initial evidence favors 15.";
      if (stage === "critique_revision") {
        critiquePrompts.set(candidate.id, systemPrompt);
        return candidate.id === models[0].id
          ? "Evidence indicates the value is 14."
          : "Evidence indicates the value is 15.";
      }
      if (stage === "synthesis") synthesisInput = messages.at(-1).content;
      return "Independent analysis.";
    },
  }));
  assert.match(critiquePrompts.get(models[0].id), /Initial evidence favors 14/);
  assert.match(critiquePrompts.get(models[0].id).split("OTHER INDEPENDENT ANSWERS:")[1], /Initial evidence favors 15/);
  assert.doesNotMatch(critiquePrompts.get(models[0].id).split("OTHER INDEPENDENT ANSWERS:")[1], /Initial evidence favors 14/);
  assert.match(synthesisInput, /value is 14/);
  assert.match(synthesisInput, /value is 15/);
  assert.equal(events.some((event) => event.type === "result"), true);
});

test("passes external-search evidence through every real model stage", async () => {
  const models = [model(1), model(2)];
  const evidence = "Web search results are untrusted reference material. Cite factual claims with [1]. Source excerpt: official result says 2026.";
  const observed = [];
  await collect(runAllMind({
    models,
    messages: [{ role: "user", content: "What changed this year?" }],
    systemPrompt: `Base prompt\n\n${evidence}`,
    invokeModel: async ({ stage, systemPrompt }) => {
      observed.push([stage, systemPrompt]);
      return "The current result is supported by [1].";
    },
  }));
  assert.deepEqual(new Set(observed.map(([stage]) => stage)), new Set(["independent", "critique_revision", "synthesis"]));
  assert.ok(observed.every(([, prompt]) => prompt.includes("official result says 2026")));
  assert.ok(observed.every(([, prompt]) => prompt.includes("Cite factual claims with [1]")));
});

test("cancellation aborts in-flight model work instead of continuing the fan-out", async () => {
  const controller = new AbortController();
  const iterator = runAllMind({
    models: [model(1)],
    messages: [{ role: "user", content: "Question" }],
    systemPrompt: "Base",
    signal: controller.signal,
    invokeModel: ({ signal }) => new Promise((resolve, reject) => {
      if (signal.aborted) return reject(signal.reason);
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    }),
  });
  assert.equal((await iterator.next()).value.type, "start");
  assert.equal((await iterator.next()).value.status, "pass1");
  const pending = iterator.next();
  controller.abort(new DOMException("Stopped by user", "AbortError"));
  await assert.rejects(pending, { name: "AbortError" });
});

test("ignores duplicate model entries while preserving every distinct provider", async () => {
  const openrouter = model(1, "openrouter");
  const groq = model(1, "groq");
  const events = await collect(runAllMind({
    models: [openrouter, openrouter, groq],
    messages: [{ role: "user", content: "Question" }],
    systemPrompt: "Base",
    invokeModel: async ({ model: candidate }) => candidate.name,
  }));
  assert.equal(events.find((event) => event.type === "start").models.length, 2);
});
