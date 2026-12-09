import * as mupdf from "mupdf";
import type {
  PageScope,
  PdfObjectInfo,
  TextRemovalMode,
} from "./pdf-types";

export interface RenderedPage {
  pageIndex: number;
  pageCount: number;
  zoom: number;
  pageWidth: number;
  pageHeight: number;
  pageX: number;
  pageY: number;
  image: ArrayBuffer;
  objects: PdfObjectInfo[];
}

export class BrowserPdfEngine {
  private document: mupdf.PDFDocument | null = null;
  private pageCount = 0;

  open(data: ArrayBuffer): number {
    const opened = mupdf.Document.openDocument(data, "application/pdf");
    if (opened.needsPassword()) {
      opened.destroy();
      throw new Error("Password-protected PDFs are not supported yet.");
    }
    const pdf = opened.asPDF();
    if (!pdf) {
      opened.destroy();
      throw new Error("The selected file is not a supported PDF.");
    }

    try {
      const nextPageCount = pdf.countPages();
      if (nextPageCount < 1) {
        throw new Error("The selected PDF has no pages.");
      }

      this.document?.destroy();
      this.document = pdf;
      this.pageCount = nextPageCount;
      return this.pageCount;
    } catch (error) {
      if (pdf !== this.document) pdf.destroy();
      throw error;
    }
  }

  render(
    pageIndex: number,
    maxWidth: number,
    maxHeight: number,
    requestedZoom: number | null,
  ): RenderedPage {
    const document = this.requireDocument();
    this.validatePage(pageIndex);
    const page = document.loadPage(pageIndex);
    let structuredText: mupdf.StructuredText | undefined;
    let pixmap: mupdf.Pixmap | undefined;

    try {
      const [x0, y0, x1, y1] = page.getBounds();
      const pageWidth = x1 - x0;
      const pageHeight = y1 - y0;
      const zoom =
        requestedZoom ??
        Math.min(maxWidth / pageWidth, maxHeight / pageHeight, 1);
      if (!Number.isFinite(zoom) || zoom <= 0) {
        throw new Error("The selected zoom level is invalid.");
      }

      pixmap = page.toPixmap(
        mupdf.Matrix.scale(zoom, zoom),
        mupdf.ColorSpace.DeviceRGB,
        false,
        true,
      );
      structuredText = page.toStructuredText(
        "preserve-spans,preserve-images,vectors",
      );
      const image = toArrayBuffer(pixmap.asPNG());

      return {
        pageIndex,
        pageCount: this.pageCount,
        zoom,
        pageWidth,
        pageHeight,
        pageX: x0,
        pageY: y0,
        image,
        objects: this.inspectPage(structuredText, pageIndex),
      };
    } finally {
      structuredText?.destroy();
      pixmap?.destroy();
      page.destroy();
    }
  }

  remove(
    object: PdfObjectInfo,
    currentPage: number,
    scope: PageScope,
    textMode: TextRemovalMode,
  ): number {
    const before = this.save();
    try {
      return this.applyRemoval(object, currentPage, scope, textMode);
    } catch (error) {
      this.open(before);
      throw error;
    }
  }

  private applyRemoval(
    object: PdfObjectInfo,
    currentPage: number,
    scope: PageScope,
    textMode: TextRemovalMode,
  ): number {
    const document = this.requireDocument();
    const pageIndexes =
      scope === "document"
        ? Array.from({ length: this.pageCount }, (_, index) => index)
        : [currentPage];
    let removed = 0;

    for (const pageIndex of pageIndexes) {
      this.validatePage(pageIndex);
      const page = document.loadPage(pageIndex);
      let structuredText: mupdf.StructuredText | undefined;
      let pageRemoved = 0;

      try {
        structuredText = page.toStructuredText(
          "preserve-spans,preserve-images,vectors",
        );
        const pageObjects = this.inspectPage(structuredText, pageIndex);

        if (object.type === "text") {
          const candidates =
            textMode === "content"
              ? this.findTextMatches(page, object.content ?? "")
              : pageObjects
                  .filter(
                    (item) =>
                      item.type === "text" &&
                      item.content === object.content &&
                      Math.abs(item.bbox[0] - object.bbox[0]) <= 2 &&
                      Math.abs(item.bbox[1] - object.bbox[1]) <= 2,
                  )
                  .map((item) => item.bbox);

          for (const bbox of candidates) {
            addRedaction(page, bbox);
            pageRemoved += 1;
          }
          if (pageRemoved) {
            page.applyRedactions(
              false,
              mupdf.PDFPage.REDACT_IMAGE_NONE,
              mupdf.PDFPage.REDACT_LINE_ART_NONE,
              mupdf.PDFPage.REDACT_TEXT_REMOVE,
            );
          }
        } else {
          const matchingObjects = pageObjects.filter(
            (item) =>
              item.type === object.type && intersects(item.bbox, object.bbox),
          );
          if (matchingObjects.length) {
            const target =
              object.type === "vector" ? expandRect(object.bbox, 1) : object.bbox;
            addRedaction(page, target);
            page.applyRedactions(
              false,
              object.type === "image"
                ? mupdf.PDFPage.REDACT_IMAGE_REMOVE
                : mupdf.PDFPage.REDACT_IMAGE_NONE,
              object.type === "vector"
                ? mupdf.PDFPage.REDACT_LINE_ART_REMOVE_IF_TOUCHED
                : mupdf.PDFPage.REDACT_LINE_ART_NONE,
              mupdf.PDFPage.REDACT_TEXT_NONE,
            );
            pageRemoved = matchingObjects.length;
          }
        }
      } finally {
        structuredText?.destroy();
        page.destroy();
      }
      removed += pageRemoved;
    }

    return removed;
  }

  save(): ArrayBuffer {
    const buffer = this.requireDocument().saveToBuffer("garbage");
    try {
      return toArrayBuffer(buffer.asUint8Array());
    } finally {
      buffer.destroy();
    }
  }

  destroy() {
    this.document?.destroy();
    this.document = null;
    this.pageCount = 0;
  }

  private inspectPage(
    structuredText: mupdf.StructuredText,
    pageIndex: number,
  ): PdfObjectInfo[] {
    const objects: PdfObjectInfo[] = [];
    let textBlock: { bbox: mupdf.Rect; content: string } | undefined;
    let sequence = 0;

    structuredText.walk({
      beginTextBlock(bbox) {
        textBlock = { bbox, content: "" };
      },
      onChar(character, _origin, font) {
        if (textBlock) textBlock.content += character;
        font.destroy();
      },
      endTextBlock() {
        if (!textBlock) return;
        const content = textBlock.content.trim();
        if (content) {
          objects.push({
            id: `page-${pageIndex}-text-${sequence++}`,
            type: "text",
            bbox: normalizeRect(textBlock.bbox),
            details: textSnippet(content),
            content,
          });
        }
        textBlock = undefined;
      },
      onImageBlock(bbox, _transform, image) {
        const details = `${image.getWidth()} x ${image.getHeight()} px`;
        image.destroy();
        objects.push({
          id: `page-${pageIndex}-image-${sequence++}`,
          type: "image",
          bbox: normalizeRect(bbox),
          details,
        });
      },
      onVector(bbox) {
        objects.push({
          id: `page-${pageIndex}-vector-${sequence++}`,
          type: "vector",
          bbox: normalizeRect(bbox),
          details: "Vector graphic",
        });
      },
    });

    return objects;
  }

  private findTextMatches(page: mupdf.PDFPage, content: string): mupdf.Rect[] {
    if (!content.trim()) return [];
    return page.search(content, {}).flat().map(quadToRect);
  }

  private requireDocument(): mupdf.PDFDocument {
    if (!this.document) throw new Error("Open a PDF before using this action.");
    return this.document;
  }

  private validatePage(index: number) {
    if (!Number.isInteger(index) || index < 0 || index >= this.pageCount) {
      throw new Error("The requested page is outside this document.");
    }
  }
}

function addRedaction(page: mupdf.PDFPage, bbox: mupdf.Rect) {
  const annotation = page.createAnnotation("Redact");
  annotation.setRect(bbox);
  annotation.update();
}

function quadToRect(quad: mupdf.Quad): mupdf.Rect {
  const xs = [quad[0], quad[2], quad[4], quad[6]];
  const ys = [quad[1], quad[3], quad[5], quad[7]];
  return [
    Math.min(...xs),
    Math.min(...ys),
    Math.max(...xs),
    Math.max(...ys),
  ];
}

function normalizeRect(rect: mupdf.Rect): mupdf.Rect {
  return [
    Math.min(rect[0], rect[2]),
    Math.min(rect[1], rect[3]),
    Math.max(rect[0], rect[2]),
    Math.max(rect[1], rect[3]),
  ];
}

function expandRect(rect: mupdf.Rect, amount: number): mupdf.Rect {
  return [
    rect[0] - amount,
    rect[1] - amount,
    rect[2] + amount,
    rect[3] + amount,
  ];
}

function intersects(first: mupdf.Rect, second: mupdf.Rect): boolean {
  return (
    first[0] <= second[2] &&
    first[2] >= second[0] &&
    first[1] <= second[3] &&
    first[3] >= second[1]
  );
}

function textSnippet(content: string): string {
  const singleLine = content.replace(/\s+/g, " ");
  return singleLine.length > 40 ? `${singleLine.slice(0, 40)}...` : singleLine;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}
