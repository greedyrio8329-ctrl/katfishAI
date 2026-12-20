const CATALOG_URL = "https://api.groq.com/openai/v1/models";

// Restrict Groq to models documented as available on its free developer tier.
// Check the live account catalog too, so retired or ungranted models aren't shown.
export const GROQ_FREE_MODELS = new Map([
  ["openai/gpt-oss-20b", "GPT-OSS 20B"],
  ["openai/gpt-oss-120b", "GPT-OSS 120B"],
  ["qwen/qwen3.8-27b", "Qwen 3.8 27B"],
]);

export async function getGroqFreeModels() {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return [];

  try {
    const response = await fetch(CATALOG_URL, {
      cache: "no-store",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
    });
    if (!response.ok) return [];

    const catalog = await response.json();
    if (!Array.isArray(catalog.data)) return [];

    return catalog.data
      .filter((model) => GROQ_FREE_MODELS.has(model.id) && model.active !== false)
      .map((model) => ({
        id: `groq:${model.id}`,
        provider: "groq",
        upstreamId: model.id,
        name: `${GROQ_FREE_MODELS.get(model.id)} · Groq free tier`,
        ...(Number.isFinite(Number(model.context_window || model.context_length)) && Number(model.context_window || model.context_length) > 0
          ? { contextLength: Number(model.context_window || model.context_length) }
          : {}),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}
