import { NextResponse } from "next/server";
import { getFreeTextModels } from "../../../lib/openrouter.js";
import { getGroqFreeModels } from "../../../lib/groq.js";

export const runtime = "nodejs";

export async function GET() {
  const [freeModels, groqModels] = await Promise.all([
    getFreeTextModels(),
    getGroqFreeModels(),
  ]);
  return NextResponse.json({
    models: [
      { id: "openrouter/free", provider: "openrouter", name: "Free Model Router · auto-pick", supportsImages: freeModels.some((model) => model.supportsImages) },
      ...freeModels,
      ...groqModels,
    ],
  });
}
