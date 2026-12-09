import type {
  PageScope,
  PdfObjectInfo,
  TextRemovalMode,
  WorkerRequest,
  WorkerResponse,
} from "./pdf-types";

type RequestWithoutId = WorkerRequest extends infer Request
  ? Request extends { id: number }
    ? Omit<Request, "id">
    : never
  : never;

export class PdfWorkerClient {
  private readonly worker = new Worker(
    new URL("./pdf.worker.ts", import.meta.url),
    { type: "module" },
  );
  private failure?: Error;
  private nextId = 0;
  private resolveReady: (() => void) | undefined;
  private readonly ready = new Promise<void>((resolve) => {
    this.resolveReady = resolve;
  });
  private readonly pending = new Map<
    number,
    {
      resolve: (value: WorkerResponse) => void;
      reject: (error: Error) => void;
    }
  >();

  constructor() {
    this.worker.addEventListener(
      "message",
      (event: MessageEvent<WorkerResponse | { type: "ready" }>) => {
        const response = event.data;
        if (response.type === "ready") {
          this.resolveReady?.();
          this.resolveReady = undefined;
          return;
        }
        const pending = this.pending.get(response.id);
        if (!pending) return;
        this.pending.delete(response.id);
        if (response.type === "error") {
          pending.reject(new Error(response.message));
        } else {
          pending.resolve(response);
        }
      },
    );

    this.worker.addEventListener("error", (event) => {
      const error = new Error(event.message || "PDF worker failed.");
      this.stop(error);
    });
  }

  open(data: ArrayBuffer) {
    return this.expectResponse(
      this.request({ type: "open", data }, [data]),
      "opened",
    );
  }

  render(
    pageIndex: number,
    maxWidth: number,
    maxHeight: number,
    zoom: number | null,
  ) {
    return this.expectResponse(
      this.request({ type: "render", pageIndex, maxWidth, maxHeight, zoom }),
      "rendered",
    );
  }

  remove(
    object: PdfObjectInfo,
    currentPage: number,
    scope: PageScope,
    textMode: TextRemovalMode,
  ) {
    return this.expectResponse(
      this.request({ type: "remove", object, currentPage, scope, textMode }),
      "removed",
    );
  }

  save() {
    return this.expectResponse(this.request({ type: "save" }), "saved");
  }

  destroy() {
    this.stop(new Error("PDF worker was closed."));
  }

  private stop(error: Error) {
    if (this.failure) return;
    this.failure = error;
    this.worker.terminate();
    this.resolveReady?.();
    this.resolveReady = undefined;
    for (const pending of this.pending.values()) {
      pending.reject(error);
    }
    this.pending.clear();
  }

  private request(
    command: RequestWithoutId,
    transfer: Transferable[] = [],
  ): Promise<WorkerResponse> {
    if (this.failure) return Promise.reject(this.failure);
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      void this.ready.then(() => {
        if (!this.pending.has(id)) return;
        try {
          this.worker.postMessage({ ...command, id }, transfer);
        } catch (error) {
          this.pending.delete(id);
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      });
    });
  }

  private async expectResponse<T extends WorkerResponse["type"]>(
    response: Promise<WorkerResponse>,
    expected: T,
  ): Promise<Extract<WorkerResponse, { type: T }>> {
    const result = await response;
    if (result.type !== expected) {
      throw new Error(`Unexpected PDF worker response: ${result.type}`);
    }
    return result as Extract<WorkerResponse, { type: T }>;
  }
}
