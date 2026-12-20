import test from "node:test";
import assert from "node:assert/strict";
import { invokeTextModel } from "./model-provider.js";

const candidate = {
  id: "provider/model:free",
  provider: "openrouter",
  name: "Test model",
};

async function withMockFetch(mockFetch, callback) {
  const previousFetch = globalThis.fetch;
  const previousKey = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = "test-key";
  globalThis.fetch = mockFetch;
  try {
    await callback();
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = previousKey;
  }
}

test("extracts text-block arrays returned by OpenAI-compatible providers", async () => {
  await withMockFetch(async () => new Response(JSON.stringify({
    choices: [{ message: { content: [{ type: "text", text: "Model output." }, { type: "image", image_url: "ignored" }] } }],
  }), { status: 200, headers: { "content-type": "application/json" } }), async () => {
    assert.equal(await invokeTextModel({ model: candidate, systemPrompt: "Base", messages: [] }), "Model output.");
  });
});

test("fits long chat context to the discovered model context window and preserves the latest prompt", async () => {
  let sentBody;
  await withMockFetch(async (_url, options) => {
    sentBody = JSON.parse(options.body);
    return new Response(JSON.stringify({ choices: [{ message: { content: "Fitted answer" } }] }), { status: 200 });
  }, async () => {
    const smallContextModel = { ...candidate, contextLength: 4096 };
    const longHistory = [
      { role: "user", content: "Old history ".repeat(7000) },
      { role: "assistant", content: "Earlier answer ".repeat(7000) },
      { role: "user", content: "Latest question must remain." },
    ];
    await invokeTextModel({ model: smallContextModel, systemPrompt: "System instructions ".repeat(1000), messages: longHistory });
  });
  const system = sentBody.messages[0].content;
  const user = sentBody.messages.at(-1).content;
  assert.ok(system.includes("Prompt context compacted"));
  assert.ok(system.length < 5_500);
  assert.ok(user.includes("Latest question must remain."));
  assert.ok(sentBody.messages.reduce((size, message) => size + message.content.length, 0) < 7_000);
});

test("surfaces upstream 400 details, including nested provider diagnostics", async () => {
  await withMockFetch(async () => new Response(JSON.stringify({
    error: { message: "Provider returned error", metadata: { raw: "The model requires a different request format." } },
  }), { status: 400 }), async () => {
    await assert.rejects(
      invokeTextModel({ model: candidate, systemPrompt: "Base", messages: [] }),
      /OpenRouter returned an error \(400\): Provider returned error: The model requires a different request format\./,
    );
  });
});

test("uses a structured answer tool for endpoints that explicitly require tool choices", async () => {
  let count = 0;
  let firstBody;
  let secondBody;
  const model = { ...candidate };
  await withMockFetch(async (_url, options) => {
    count += 1;
    const body = JSON.parse(options.body);
    if (count === 1) {
      firstBody = body;
      return new Response(JSON.stringify({ error: { message: "The toolcall model requires a non-empty 'tools' array; it can only respond with a tool choice" } }), { status: 400 });
    }
    secondBody = body;
    return new Response(JSON.stringify({
      choices: [{ message: { content: null, tool_calls: [{
        type: "function", function: { name: "submit_model_answer", arguments: JSON.stringify({ answer: "Actual model answer." }) },
      }] } }],
    }), { status: 200 });
  }, async () => {
    assert.equal(await invokeTextModel({ model, systemPrompt: "Base", messages: [] }), "Actual model answer.");
  });
  assert.equal(count, 2);
  assert.equal(firstBody.tools, undefined);
  assert.equal(secondBody.tools[0].function.name, "submit_model_answer");
  assert.equal(secondBody.tool_choice, "required");
  assert.equal(model.requiresToolOutput, true);
});

test("honors a short Retry-After header once and then resumes model work", async () => {
  let count = 0;
  await withMockFetch(async () => {
    count += 1;
    if (count === 1) return new Response(JSON.stringify({ error: { message: "rate limit" } }), { status: 429, headers: { "retry-after": "0.001" } });
    return new Response(JSON.stringify({ choices: [{ message: { content: "Recovered response." } }] }), { status: 200 });
  }, async () => {
    assert.equal(await invokeTextModel({ model: candidate, systemPrompt: "Base", messages: [] }), "Recovered response.");
  });
  assert.equal(count, 2);
});

test("does not retry a rate limit unless the provider supplies a short Retry-After", async () => {
  let count = 0;
  await withMockFetch(async () => {
    count += 1;
    return new Response(JSON.stringify({ error: { message: "rate limit" } }), { status: 429 });
  }, async () => {
    await assert.rejects(invokeTextModel({ model: candidate, systemPrompt: "Base", messages: [] }), /429/);
  });
  assert.equal(count, 1);
});

test("reports tool-call-only model results instead of treating them as text", async () => {
  await withMockFetch(async () => new Response(JSON.stringify({
    choices: [{ message: { content: null, tool_calls: [{ type: "function", function: { name: "lookup" } }] } }],
  }), { status: 200 }), async () => {
    await assert.rejects(
      invokeTextModel({ model: candidate, systemPrompt: "Base", messages: [] }),
      /requires a tool protocol not available/,
    );
  });
});
