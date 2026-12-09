import { BrowserPdfEngine } from "./pdf-engine";
import type { WorkerRequest, WorkerResponse } from "./pdf-types";

const worker = self as DedicatedWorkerGlobalScope;
const engine = new BrowserPdfEngine();

worker.addEventListener("message", (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  try {
    switch (request.type) {
      case "open":
        send({ id: request.id, type: "opened", pageCount: engine.open(request.data) });
        break;
      case "render": {
        const result = engine.render(
          request.pageIndex,
          request.maxWidth,
          request.maxHeight,
          request.zoom,
        );
        send({ id: request.id, type: "rendered", ...result }, [result.image]);
        break;
      }
      case "remove":
        send({
          id: request.id,
          type: "removed",
          count: engine.remove(
            request.object,
            request.currentPage,
            request.scope,
            request.textMode,
          ),
        });
        break;
      case "save": {
        const data = engine.save();
        send({ id: request.id, type: "saved", data }, [data]);
        break;
      }
    }
  } catch (error) {
    send({
      id: request.id,
      type: "error",
      message: error instanceof Error ? error.message : String(error),
    });
  }
});

worker.postMessage({ type: "ready" });

worker.addEventListener("close", () => engine.destroy());

function send(response: WorkerResponse, transfer: Transferable[] = []) {
  worker.postMessage(response, transfer);
}
