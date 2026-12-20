import { runAllMind } from "./all-mind.js";

export function createAllMindResponse({ models, messages, systemPrompt, preferredModelId, requestSignal, sources = [], invokeModel }) {
  const streamController = new AbortController();
  const abortFromRequest = () => streamController.abort(requestSignal?.reason);
  if (requestSignal?.aborted) abortFromRequest();
  else requestSignal?.addEventListener("abort", abortFromRequest, { once: true });
  const encoder = new TextEncoder();
  const eventStream = new ReadableStream({
    async start(controller) {
      const write = (event) => controller.enqueue(encoder.encode(`data: ${JSON.stringify({ katfish_all_mind: event })}\n\n`));
      try {
        for await (const event of runAllMind({
          models,
          messages,
          systemPrompt,
          preferredModelId,
          signal: streamController.signal,
          invokeModel,
        })) {
          if (event.type === "result") {
            if (sources.length) write({ type: "sources", sources });
            for (let offset = 0; offset < event.answer.length; offset += 600) {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: event.answer.slice(offset, offset + 600) } }] })}\n\n`));
            }
            write({ type: "result_meta", participating: event.participating, failed: event.failed, partial: Boolean(event.partial) });
          } else {
            write(event);
          }
        }
        controller.close();
      } catch (error) {
        if (!streamController.signal.aborted) {
          write({ type: "error", message: error?.message || "ALL-MIND orchestration failed." });
          controller.close();
        } else {
          try { controller.close(); } catch {}
        }
      } finally {
        requestSignal?.removeEventListener("abort", abortFromRequest);
      }
    },
    cancel(reason) {
      streamController.abort(reason);
      requestSignal?.removeEventListener("abort", abortFromRequest);
    },
  });

  return new Response(eventStream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
