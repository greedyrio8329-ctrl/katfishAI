export async function invokeTextModel({ model, systemPrompt, messages, signal }) {
  const isGroq = model.provider === "groq";
  const apiKey = isGroq ? process.env.GROQ_API_KEY : process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error(`${isGroq ? "Groq" : "OpenRouter"} is not configured on the server.`);

  const controller = new AbortController();
  const abortWithRequest = () => controller.abort(signal?.reason);
  if (signal?.aborted) abortWithRequest();
  else signal?.addEventListener("abort", abortWithRequest, { once: true });
  const timeout = setTimeout(() => controller.abort(new Error("Model request timed out after 45 seconds.")), 45_000);
  const modelId = isGroq ? model.upstreamId : model.id;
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
        messages: [{ role: "system", content: systemPrompt }, ...messages],
        stream: false,
        max_tokens: 900,
      }),
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) {
      const error = new Error(response.status === 429
        ? `${isGroq ? "Groq" : "OpenRouter"} returned a rate limit (429).`
        : `${isGroq ? "Groq" : "OpenRouter"} returned an error (${response.status}).`);
      error.status = response.status;
      throw error;
    }
    const result = await response.json();
    const content = result?.choices?.[0]?.message?.content;
    if (typeof content !== "string") throw new Error("The provider returned an invalid text response.");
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
