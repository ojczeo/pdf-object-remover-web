import { afterEach, describe, expect, it } from "vitest";
import { BrowserPdfEngine } from "./pdf-engine";

const engines: BrowserPdfEngine[] = [];

afterEach(() => {
  for (const engine of engines.splice(0)) engine.destroy();
});

describe("BrowserPdfEngine", () => {
  it("inspects text, vector, and image objects from local PDF bytes", () => {
    const engine = createEngine(makeFixture());
    const page = engine.render(0, 600, 400, null);

    expect(page.pageCount).toBe(2);
    expect(page.objects.some((object) => object.type === "text" && object.content === "SECRET")).toBe(true);
    expect(page.objects.some((object) => object.type === "vector")).toBe(true);
    expect(page.objects.some((object) => object.type === "image")).toBe(true);
  });

  it("removes text at the selected location throughout the document", () => {
    const engine = createEngine(makeFixture());
    const firstPage = engine.render(0, 600, 400, null);
    const target = firstPage.objects.find(
      (object) => object.type === "text" && object.content === "SECRET",
    );
    expect(target).toBeDefined();

    expect(engine.remove(target!, 0, "document", "location")).toBe(2);

    const savedEngine = createEngine(engine.save());
    const secondPage = savedEngine.render(1, 600, 400, null);
    const remainingSecrets = secondPage.objects.filter(
      (object) => object.type === "text" && object.content === "SECRET",
    );
    expect(remainingSecrets).toHaveLength(1);
    expect(remainingSecrets[0].bbox[0]).toBeGreaterThan(100);
    expect(secondPage.objects.some((object) => object.content === "KEEP")).toBe(true);
  });

  it("removes text with matching content regardless of its position", () => {
    const engine = createEngine(makeFixture());
    const firstPage = engine.render(0, 600, 400, null);
    const target = firstPage.objects.find(
      (object) => object.type === "text" && object.content === "SECRET",
    );
    expect(target).toBeDefined();

    expect(engine.remove(target!, 0, "document", "content")).toBe(3);

    const savedEngine = createEngine(engine.save());
    for (const pageIndex of [0, 1]) {
      const page = savedEngine.render(pageIndex, 600, 400, null);
      expect(page.objects.some((object) => object.content === "SECRET")).toBe(false);
      expect(page.objects.some((object) => object.content === "KEEP")).toBe(true);
    }
  });

  it("removes images through the approved bounding-box redaction fallback", () => {
    const engine = createEngine(makeFixture());
    const page = engine.render(0, 600, 400, null);
    const image = page.objects.find((object) => object.type === "image");
    expect(image).toBeDefined();

    expect(engine.remove(image!, 0, "page", "location")).toBe(1);

    const updatedPage = engine.render(0, 600, 400, null);
    expect(updatedPage.objects.some((object) => object.type === "image")).toBe(false);
    expect(updatedPage.objects.some((object) => object.type === "text" && object.content === "SECRET")).toBe(true);
  });

  it("removes vector graphics without redacting nearby text", () => {
    const engine = createEngine(makeFixture());
    const page = engine.render(0, 600, 400, null);
    const vector = page.objects.find((object) => object.type === "vector");
    expect(vector).toBeDefined();

    expect(engine.remove(vector!, 0, "page", "location")).toBe(1);

    const updatedPage = engine.render(0, 600, 400, null);
    expect(updatedPage.objects.some((object) => object.type === "vector")).toBe(false);
    expect(updatedPage.objects.some((object) => object.content === "SECRET")).toBe(true);
    expect(updatedPage.objects.some((object) => object.type === "image")).toBe(true);
  });
});

function createEngine(data: ArrayBuffer) {
  const engine = new BrowserPdfEngine();
  engine.open(data);
  engines.push(engine);
  return engine;
}

function makeFixture(): ArrayBuffer {
  const streams = [
    "BT /F1 14 Tf 40 150 Td (SECRET) Tj ET\nBT /F1 14 Tf 40 30 Td (KEEP) Tj ET\n0 0 1 rg 40 80 100 40 re f\nq 30 0 0 30 150 100 cm /Im1 Do Q\n",
    "BT /F1 14 Tf 40 150 Td (SECRET) Tj ET\nBT /F1 14 Tf 160 90 Td (SECRET) Tj ET\nBT /F1 14 Tf 40 30 Td (KEEP) Tj ET\n",
  ];
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>",
    pageObject(6),
    pageObject(7),
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    streamObject(streams[0]),
    streamObject(streams[1]),
    "<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /ASCIIHexDecode /Length 3 >>\nstream\nFF>\nendstream",
  ];

  const chunks = ["%PDF-1.4\n"];
  const offsets = [0];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(new TextEncoder().encode(chunks.join("")).length);
    const objectNumber = index + 1;
    const object = objects[index];
    chunks.push(
      `${objectNumber} 0 obj\n${object}\nendobj\n`,
    );
  }
  const xrefOffset = new TextEncoder().encode(chunks.join("")).length;
  chunks.push(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1)) {
    chunks.push(`${String(offset).padStart(10, "0")} 00000 n \n`);
  }
  chunks.push(
    `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );
  const bytes = new TextEncoder().encode(chunks.join(""));
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

function pageObject(contentObject: number): string {
  return `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 5 0 R >> /XObject << /Im1 8 0 R >> >> /Contents ${contentObject} 0 R >>`;
}

function streamObject(stream: string): string {
  return `<< /Length ${stream.length} >>\nstream\n${stream}endstream`;
}
