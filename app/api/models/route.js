import { NextResponse } from "next/server";

export async function GET() {
  // Keep the app on this open-weight model so it won't silently route to a paid model.
  return NextResponse.json({
    models: [{ id: "openai/gpt-oss-20b", name: "GPT-OSS 20B · free-tier model" }],
  });
}
