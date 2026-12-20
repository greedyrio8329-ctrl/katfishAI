const ANSWER_TOOL = {
  type: "function",
  function: {
    name: "submit_model_answer",
    description: "Submit the model's text answer for this ALL-MIND stage. This is an answer format, not a request to run an external tool.",
    parameters: {
      type: "object",
      properties: { answer: { type: "string", description: "Your complete answer, including relevant uncertainty." } },
      required: ["answer"],
      additionalProperties: false,
    },
  },
};
const MAX_AUTOMATIC_RETRY_WAIT_SECONDS = 5;

function toolAnswer(message) {
  const call = message?.tool_calls?.find((item) => item?.function?.name === ANSWER_TOOL.function.name);
  if (!call || typeof call.function?.arguments !== "string") return "";
  try {
    const parsed = JSON.parse(call.function.arguments);
    return typeof parsed?.answer === "string" ? parsed.answer : "";
  } catch {
    return "";
  }
}

function messageText(message, allowAnswerTool = false) {
  const content = message?.content;
  if (typeof content === "string" && content.trim()) return content;
  if (Array.isArray(content)) {
    const text = content.flatMap((part) => typeof part?.text === "string" ? [part.text] : []).join("\n");
    if (text.trim()) return text;
  }
  if (allowAnswerTool) {
    const answer = toolAnswer(message);
    if (answer.trim()) return answer;
  }
  if (typeof message?.refusal === "string" && message.refusal.trim()) return message.refusal;
  if (Array.isArray(message?.tool_calls) && message.tool_calls.length) {
    throw new Error(allowAnswerTool
      ? "Tool-only model did not return the required answer field."
      : "Model returned tool calls instead of text. This model requires a tool protocol not available for its response.");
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

function parseRetryAfter(response) {
  const header = response.headers.get("retry-after");
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds > 0) return seconds;
  const date = Date.parse(header);
  return Number.isFinite(date) ? Math.max(0, (date - Date.now()) / 1000) || null : null;
}

async function providerError(response, provider) {
  let details = "";
  try {
    const body = await response.text();
    try {
      const parsed = JSON.parse(body);
      const error = parsed?.error;
      details = error?.message || parsed?.message || "";
      const raw = error?.metadata?.raw || error?.metadata?.provider_error;
      if (typeof raw === "string" && raw.trim() && raw.trim() !== details.trim()) {
        details = `${details ? `${details}: ` : ""}${raw}`;
      }
      if (error?.provider_name && !details.includes(error.provider_name)) details = `${details} (${error.provider_name})`;
    } catch {
      details = body;
    }
  } catch {}
  const cleanDetails = typeof details === "string"
    ? details.replace(/\s+/g, " ").trim().slice(0, 320)
    : "";
  const error = new Error(`${provider} returned an error (${response.status})${cleanDetails ? `: ${cleanDetails}` : "."}`);
  error.status = response.status;
  error.retryAfterSeconds = parseRetryAfter(response);
  return error;
}

function delayWithSignal(milliseconds, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason || new DOMException("Aborted", "AbortError"));
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, milliseconds);
    const onAbort = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      reject(signal.reason || new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function toolOnlyError(error) {
  return error?.status === 400 && /requires? (?:a non-empty )?['"]?tools?['"]? array|only respond with a tool choice/i.test(error.message);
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
  const timeout = setTimeout(() => controller.abort(new Error("Model request timed out after 25 seconds.")), 25_000);
  const modelId = isGroq ? model.upstreamId : model.id;
  const maxTokens = 600;
  const fittedSystemPrompt = fitSystemPrompt(systemPrompt, model, maxTokens);
  const endpoint = isGroq
    ? "https://api.groq.com/openai/v1/chat/completions"
    : "https://openrouter.ai/api/v1/chat/completions";
  const baseBody = {
    model: modelId,
    messages: [{ role: "system", content: fittedSystemPrompt }, ...fitMessages(messages, model, fittedSystemPrompt, maxTokens)],
    stream: false,
    max_tokens: maxTokens,
  };
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    ...(isGroq ? {} : {
      "HTTP-Referer": "https://katfishai.vercel.app",
      "X-Title": "Katfish AI ALL-MIND",
    }),
  };

  const send = async (body) => {
    let response = await fetch(endpoint, {
      method: "POST", headers, body: JSON.stringify(body), signal: controller.signal, cache: "no-store",
    });
    if (response.status === 429) {
      const firstError = await providerError(response, providerName);
      const retryAfter = firstError.retryAfterSeconds;
      if (retryAfter && retryAfter <= MAX_AUTOMATIC_RETRY_WAIT_SECONDS) {
        await delayWithSignal(retryAfter * 1000, controller.signal);
        response = await fetch(endpoint, {
          method: "POST", headers, body: JSON.stringify(body), signal: controller.signal, cache: "no-store",
        });
        if (response.status === 429) {
          const retryError = await providerError(response, providerName);
          retryError.rateLimitRetryAttempted = true;
          retryError.retryAfterSeconds ||= retryAfter;
          throw retryError;
        }
      } else {
        throw firstError;
      }
    }
    return response;
  };

  try {
    const toolBody = {
      ...baseBody,
      tools: [ANSWER_TOOL],
      tool_choice: "required",
    };
    let useToolOutput = model.requiresToolOutput === true;
    let response = await send(useToolOutput ? toolBody : baseBody);
    if (!response.ok) {
      let error = await providerError(response, providerName);
      if (!isGroq && !useToolOutput && toolOnlyError(error)) {
        // Some free endpoints expose only a required function-choice interface.
        // Use a structured answer field, not an external or simulated tool result.
        model.requiresToolOutput = true;
        useToolOutput = true;
        response = await send(toolBody);
        if (!response.ok) error = await providerError(response, providerName);
        else error = null;
      }
      if (error) throw error;
    }
    const result = await response.json();
    const content = messageText(result?.choices?.[0]?.message, useToolOutput);
    if (!content.trim()) throw new Error("Provider returned an empty response with no text content.");
    return content;
  } catch (error) {
    if (signal?.aborted) throw signal.reason || error;
    if (controller.signal.aborted) throw new Error("Model request timed out after 25 seconds.");
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abortWithRequest);
  }
}
