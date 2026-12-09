import { afterEach, expect, it, vi } from "vitest";
import { PdfWorkerClient } from "./worker-client";

const workers: FakeWorker[] = [];

afterEach(() => {
  workers.splice(0);
  vi.unstubAllGlobals();
});

it("waits for the worker ready message before sending requests", async () => {
  vi.stubGlobal("Worker", FakeWorker);
  const client = new PdfWorkerClient();
  const worker = workers[0];
  const opening = client.open(new ArrayBuffer(4));

  await Promise.resolve();
  expect(worker.requests).toHaveLength(0);

  worker.emit({ type: "ready" });
  await Promise.resolve();
  expect(worker.requests).toHaveLength(1);
  expect(worker.requests[0].message).toMatchObject({
    id: 0,
    type: "open",
  });

  worker.emit({ id: 0, type: "opened", pageCount: 1 });
  await expect(opening).resolves.toMatchObject({
    type: "opened",
    pageCount: 1,
  });
  client.destroy();
});

class FakeWorker extends EventTarget {
  readonly requests: { message: unknown; transfer: Transferable[] }[] = [];

  constructor() {
    super();
    workers.push(this);
  }

  postMessage(message: unknown, transfer: Transferable[] = []) {
    this.requests.push({ message, transfer });
  }

  terminate() {}

  emit(data: unknown) {
    this.dispatchEvent(new MessageEvent("message", { data }));
  }
}

it("rejects pending and subsequent commands after a startup failure", async () => {
  vi.stubGlobal("Worker", FakeWorker);
  const client = new PdfWorkerClient();
  const opening = client.open(new ArrayBuffer(4));
  workers[0].dispatchEvent(new Event("error"));
  await expect(opening).rejects.toThrow("PDF worker failed");
  await expect(client.save()).rejects.toThrow("PDF worker failed");
});
