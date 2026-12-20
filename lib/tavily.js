export async function searchWeb(query, requestSignal) {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) {
    throw new Error("Web search needs TAVILY_API_KEY. Add it to your server environment, then redeploy.");
  }

  const controller = new AbortController();
  const abortWithRequest = () => controller.abort(requestSignal?.reason);
  if (requestSignal?.aborted) abortWithRequest();
  else requestSignal?.addEventListener("abort", abortWithRequest, { once: true });
  const timeout = setTimeout(() => controller.abort(new Error("Search timed out.")), 12_000);
  try {
    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        search_depth: "basic",
        max_results: 5,
        include_answer: false,
        include_raw_content: false,
      }),
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new Error("Web search credentials were rejected. Check TAVILY_API_KEY.");
      }
      const error = new Error(`Web search provider returned an error (${response.status}). Please try again.`);
      error.status = response.status;
      throw error;
    }
    const result = await response.json();
    const sources = (Array.isArray(result.results) ? result.results : []).flatMap((item) => {
      if (typeof item?.url !== "string" || typeof item?.title !== "string") return [];
      try {
        const url = new URL(item.url);
        if (!["http:", "https:"].includes(url.protocol)) return [];
        return [{
          title: item.title.slice(0, 300),
          url: url.toString(),
          snippet: typeof item.content === "string" ? item.content.slice(0, 1200) : "",
        }];
      } catch {
        return [];
      }
    }).slice(0, 5);
    if (!sources.length) throw new Error("Web search found no usable sources. Try rephrasing your query.");
    return sources;
  } finally {
    clearTimeout(timeout);
    requestSignal?.removeEventListener("abort", abortWithRequest);
  }
}
