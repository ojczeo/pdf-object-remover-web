import type { PdfObjectInfo, PageScope, TextRemovalMode } from "./pdf-types";

export interface RemovalEntry {
  object: PdfObjectInfo;
  page: number;
  scope: PageScope;
  textMode: TextRemovalMode;
  count: number;
}

interface HistoryClient {
  open(data: ArrayBuffer): Promise<unknown>;
  save(): Promise<{ data: ArrayBuffer }>;
  remove(object: PdfObjectInfo, page: number, scope: PageScope, mode: TextRemovalMode): Promise<{ count: number }>;
}

export class RemovalHistory {
  readonly entries: RemovalEntry[] = [];
  private checkpoints = new Map<number, ArrayBuffer>();

  reset(original: ArrayBuffer) {
    this.entries.length = 0;
    this.checkpoints = new Map([[0, original]]);
  }

  async remove(client: HistoryClient, command: Omit<RemovalEntry, "count">) {
    const index = this.entries.length;
    const checkpoint = index > 0 && index % 10 === 0 ? await client.save() : undefined;
    const result = await client.remove(command.object, command.page - 1, command.scope, command.textMode);
    if (result.count) {
      this.entries.push({ ...command, count: result.count });
      if (checkpoint) this.checkpoints.set(index, checkpoint.data);
    }
    return result;
  }

  async restoreBefore(client: HistoryClient, entry: RemovalEntry) {
    const index = this.entries.indexOf(entry);
    if (index < 0) throw new Error("Removal is no longer in history.");
    let start = index;
    while (!this.checkpoints.has(start)) start--;
    const checkpoint = this.checkpoints.get(start)!;
    const replay = this.entries.slice(start, index);
    await client.open(checkpoint.slice(0));
    for (const step of replay) await client.remove(step.object, step.page - 1, step.scope, step.textMode);
  }

  async undoOn(replacement: HistoryClient, entry: RemovalEntry) {
    const index = this.entries.indexOf(entry);
    await this.restoreBefore(replacement, entry);
    const revised = new RemovalHistory();
    for (const step of this.entries.slice(0, index)) revised.entries.push(step);
    revised.checkpoints = new Map([...this.checkpoints].filter(([position]) => position <= index));
    for (const step of this.entries.slice(index + 1)) await revised.remove(replacement, step);
    this.entries.length = 0;
    for (const step of revised.entries) this.entries.push(step);
    this.checkpoints = revised.checkpoints;
  }
}
