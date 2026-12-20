function messageText(message) {
  const content = message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.flatMap((part) => typeof part?.text === "string" ? [part.text] : []).join("\n");
  }
  if (typeof message?.refusal === "string") return message.refusal;
  if (Array.isArray(message?.tool_calls) && message.tool_calls.length) {
    throw new Error("Model returned tool calls instead of text. ALL-MIND currently cannot execute model-requested tools.");
  }
  return "";
}

function getContextCharBudget(model) {
  const catalogContext = Number(model.contextLength);
  // OpenRouter model metadata exposes context_length. Groq's live catalog may
  // expose context_window. Keep a conservative default when providers omit it.
  return catalogContext > 0
    ? Math.max(4_000, Math.floor(catalogContext * 2.2))
    : 16_000;
}

function fitSystemPrompt(systemPrompt, model, outputTokenReserve) {
  const maxChars = Math.max(1_200, getContextCharBudget(model) - outputTokenReserve * 4 - 1_200);
  if (systemPrompt.length <= maxChars) return systemPrompt;
  const headChars = Math.floor((maxChars - 60) * 0.58);
  const tailChars = maxChars - headChars - 60;
  return `${systemPrompt.slice(0, headChars)}\n\n[Prompt context compacted to fit this model's published context window.]\n\n${systemPrompt.slice(-tailChars)}`;
}

function fitMessages(messages, model, systemPrompt, outputTokenReserve) {
  const promptBudget = Math.max(0, getContextCharBudget(model) - systemPrompt.length - outputTokenReserve * 4);
  let remaining = promptBudget;
  const selected = [];
  for (const message of [...messages].reverse()) {
    if (remaining <= 0) break;
    if (typeof message?.content !== "string") continue;
    const content = message.content.length > remaining
      ? remaining > 1 ? `${message.content.slice(-(remaining - 1))}…` : "…"
      : message.content;
    selected.unshift({ role: message.role, content });
    remaining -= content.length;
  }
  return selected;
}

async function readProviderError(response, provider) {
  let details = "";
  try {
    const body = await response.text();
    try {
      const parsed = JSON.parse(body);
      details = parsed?.error?.message || parsed?.message || "";
    } catch {
      details = body;
    }
  } catch {}
  const cleanDetails = typeof details === "string"
    ? details.replace(/\s+/g, " ").trim().slice(0, 320)
    : "";
  const error = new Error(`${provider} returned an error (${response.status})${cleanDetails ? `: ${cleanDetails}` : "."}`);
  error.status = response.status;
  const retryAfter = Number(response.headers.get("retry-after"));
  if (Number.isFinite(retryAfter) && retryAfter > 0) error.retryAfterSeconds = retryAfter;
  throw error;
}

export async function invokeTextModel({ model, systemPrompt, messages, signal }) {
  const isGroq = model.provider === "groq";
  const providerName = isGroq ? "Groq" : "OpenRouter";
  const apiKey = isGroq ? process.env.GROQ_API_KEY : process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error(`${providerName} is not configured on the server.`);

  const controller = new AbortController();
  const abortWithRequest = () => controller.abort(signal?.reason);
  if (signal?.aborted) abortWithRequest();
  else signal?.addEventListener("abort", abortWithRequest, { once: true });
  const timeout = setTimeout(() => controller.abort(new Error("Model request timed out after 45 seconds.")), 45_000);
  const modelId = isGroq ? model.upstreamId : model.id;
  const maxTokens = 600;
  const fittedSystemPrompt = fitSystemPrompt(systemPrompt, model, maxTokens);
  try {
    const response = await fetch(isGroq
      ? "https://api.groq.com/openai/v1/chat/completions"
      : "https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        ...(isGroq ? {} : {
          "HTTP-Referer": "https://katfishai.vercel.app",
          "X-Title": "Katfish AI ALL-MIND",
        }),
      },
      body: JSON.stringify({
        model: modelId,
        messages: [{ role: "system", content: fittedSystemPrompt }, ...fitMessages(messages, model, fittedSystemPrompt, maxTokens)],
        stream: false,
        max_tokens: maxTokens,
      }),
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) await readProviderError(response, providerName);
    const result = await response.json();
    const content = messageText(result?.choices?.[0]?.message);
    if (!content.trim()) throw new Error("Provider returned an empty response with no text content.");
    return content;
  } catch (error) {
    if (signal?.aborted) throw signal.reason || error;
    if (controller.signal.aborted) throw new Error("Model request timed out after 45 seconds.");
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abortWithRequest);
  }
}
