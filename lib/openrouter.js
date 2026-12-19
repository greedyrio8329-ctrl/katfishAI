const CATALOG_URL = "https://openrouter.ai/api/v1/models";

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
      .map((model) => ({ id: model.id, name: model.name || model.id }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}
