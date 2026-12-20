const CATALOG_URL = "https://openrouter.ai/api/v1/models";

// Keep the models the user called out easy to spot when OpenRouter currently
// offers their genuinely free variants. Never manufacture entries: availability
// and zero pricing must still be confirmed against the live catalog below.
const FEATURED_FREE_MODELS = new Map([
  ["nvidia/nemotron-3-ultra-550b-a55b:free", "NVIDIA Nemotron 3 Ultra · free · reasoning"],
  ["recursive/flint-v1.1:free", "Recursive Flint 1.1 · free · coding"],
  ["deepseek/deepseek-v4.1-flash-1214:free", "DeepSeek V4.1 Flash 1214 · free"],
  ["z-ai/glm-5.3:free", "GLM-5.3 · free"],
  ["qwen/qwen3.8-27b:free", "Qwen3.8-27B · free"],
]);

export async function getFreeTextModels() {
  try {
    const response = await fetch(CATALOG_URL, {
      next: { revalidate: 3600 },
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return [];
    const catalog = await response.json();
    if (!Array.isArray(catalog.data)) return [];

    return catalog.data
      .filter((model) => {
        const inputPrice = Number(model.pricing?.prompt);
        const outputPrice = Number(model.pricing?.completion);
        return model.id?.endsWith(":free")
          && inputPrice === 0
          && outputPrice === 0
          && (model.architecture?.output_modalities || []).includes("text");
      })
      .map((model) => ({
        id: model.id,
        provider: "openrouter",
        name: FEATURED_FREE_MODELS.get(model.id) || model.name || model.id,
        supportsImages: (model.architecture?.input_modalities || []).includes("image"),
        ...(Number.isFinite(Number(model.context_length)) && Number(model.context_length) > 0
          ? { contextLength: Number(model.context_length) }
          : {}),
      }))
      .sort((a, b) => {
        const aRank = FEATURED_FREE_MODELS.has(a.id) ? [...FEATURED_FREE_MODELS.keys()].indexOf(a.id) : Infinity;
        const bRank = FEATURED_FREE_MODELS.has(b.id) ? [...FEATURED_FREE_MODELS.keys()].indexOf(b.id) : Infinity;
        return aRank - bRank || a.name.localeCompare(b.name);
      });
  } catch {
    return [];
  }
}
