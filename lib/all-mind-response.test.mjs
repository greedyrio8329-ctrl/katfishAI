import test from "node:test";
import assert from "node:assert/strict";
import { createAllMindResponse } from "./all-mind-response.js";

function fixtureModel() {
  return { id: "fixture/model:free", provider: "openrouter", name: "Fixture model" };
}

function readEvents(text) {
  return text.split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => JSON.parse(line.slice(5).trim()));
}

test("SSE response carries live pass status, sources, synthesis text, and final participation", async () => {
  const sources = [{ title: "Source", url: "https://example.test", snippet: "Evidence" }];
  const response = createAllMindResponse({
    models: [fixtureModel()],
    messages: [{ role: "user", content: "Question" }],
    systemPrompt: "Base",
    preferredModelId: "fixture/model:free",
    sources,
    invokeModel: async ({ stage }) => `${stage} response.`,
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/event-stream/);
  const events = readEvents(await response.text());
  const progress = events.map((event) => event.katfish_all_mind).filter(Boolean);
  assert.ok(progress.some((event) => event.type === "start"));
  assert.ok(progress.some((event) => event.type === "model_status" && event.status === "pass1"));
  assert.ok(progress.some((event) => event.type === "model_status" && event.status === "pass2"));
  assert.ok(progress.some((event) => event.type === "sources" && event.sources[0].url === sources[0].url));
  assert.ok(progress.some((event) => event.type === "result_meta" && event.participating.length === 1));
  assert.ok(events.some((event) => event.choices?.[0]?.delta?.content === "synthesis response."));
});

test("SSE response reports missing participation without fabricating a reply", async () => {
  const response = createAllMindResponse({
    models: [],
    messages: [{ role: "user", content: "Question" }],
    systemPrompt: "Base",
    invokeModel: async () => { throw new Error("Should not be called."); },
  });
  const events = readEvents(await response.text());
  assert.equal(events.some((event) => event.choices?.[0]?.delta), false);
  assert.ok(events.some((event) => /no configured, currently available free models/i.test(event.katfish_all_mind?.message || "")));
});

test("SSE marks a fallback answer as partial when no revision stage succeeds", async () => {
  const response = createAllMindResponse({
    models: [fixtureModel()],
    messages: [{ role: "user", content: "Question" }],
    systemPrompt: "Base",
    invokeModel: async ({ stage }) => {
      if (stage === "critique_revision") throw new Error("temporarily unavailable");
      return `${stage} response.`;
    },
  });
  const events = readEvents(await response.text());
  const progress = events.map((event) => event.katfish_all_mind).filter(Boolean);
  assert.ok(progress.some((event) => event.type === "synthesis_status" && event.status === "partial"));
  assert.ok(progress.some((event) => event.type === "result_meta" && event.partial === true));
  assert.ok(events.some((event) => event.choices?.[0]?.delta?.content === "synthesis response."));
});

test("canceling the response stream aborts downstream model work", async () => {
  let startResolve;
  let abortResolve;
  const started = new Promise((resolve) => { startResolve = resolve; });
  const aborted = new Promise((resolve) => { abortResolve = resolve; });
  const response = createAllMindResponse({
    models: [fixtureModel()],
    messages: [{ role: "user", content: "Question" }],
    systemPrompt: "Base",
    invokeModel: ({ signal }) => new Promise((resolve, reject) => {
      startResolve();
      if (signal.aborted) return reject(signal.reason);
      signal.addEventListener("abort", () => {
        abortResolve();
        reject(signal.reason);
      }, { once: true });
    }),
  });
  const reader = response.body.getReader();
  await reader.read();
  await reader.read();
  await started;
  await reader.cancel("test cancellation");
  await aborted;
});
