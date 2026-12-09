import { expect, it } from "vitest";
import { RemovalHistory } from "./removal-history";
import type { PdfObjectInfo } from "./pdf-types";

class TestDocument {
  removed: number[] = [];
  async open(data: ArrayBuffer) { this.removed = Array.from(new Uint8Array(data)); }
  async save() { return { data: Uint8Array.from(this.removed).buffer }; }
  async remove(object: PdfObjectInfo) {
    this.removed.push(Number(object.id));
    return { count: 1 };
  }
}

it("restores previews and selectively undoes removals across checkpoints", async () => {
  const history = new RemovalHistory();
  history.reset(new ArrayBuffer(0));
  const document = new TestDocument();
  for (let id = 1; id <= 13; id++) {
    await history.remove(document, {
      object: { id: String(id), type: "vector", details: "", bbox: [0, 0, 1, 1] },
      page: 1, scope: "page", textMode: "location",
    });
  }
  const rebuilt = new TestDocument();
  await history.undoOn(rebuilt, history.entries[1]);
  expect(rebuilt.removed).toEqual(document.removed.filter(id => id !== 2));
  await history.restoreBefore(rebuilt, history.entries.at(-1)!);
  expect(rebuilt.removed).toEqual(document.removed.filter(id => id !== 2 && id !== 13));
});
