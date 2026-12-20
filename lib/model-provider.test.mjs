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

test("surfaces concise upstream 400 details for diagnosing incompatible free endpoints", async () => {
  await withMockFetch(async () => new Response(JSON.stringify({ error: { message: "This model does not support max_tokens." } }), { status: 400 }), async () => {
    await assert.rejects(
      invokeTextModel({ model: candidate, systemPrompt: "Base", messages: [] }),
      /OpenRouter returned an error \(400\): This model does not support max_tokens\./,
    );
  });
});

test("reports tool-call-only model results instead of treating them as text", async () => {
  await withMockFetch(async () => new Response(JSON.stringify({
    choices: [{ message: { content: null, tool_calls: [{ type: "function", function: { name: "lookup" } }] } }],
  }), { status: 200 }), async () => {
    await assert.rejects(
      invokeTextModel({ model: candidate, systemPrompt: "Base", messages: [] }),
      /cannot execute model-requested tools/,
    );
  });
});
