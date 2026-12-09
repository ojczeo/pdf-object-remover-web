export type PdfObjectType = "image" | "text" | "vector";
export type PageScope = "page" | "document";
export type TextRemovalMode = "location" | "content";

export interface PdfObjectInfo {
  id: string;
  type: PdfObjectType;
  bbox: [number, number, number, number];
  details: string;
  content?: string;
}

export type WorkerRequest =
  | { id: number; type: "open"; data: ArrayBuffer }
  | {
      id: number;
      type: "render";
      pageIndex: number;
      maxWidth: number;
      maxHeight: number;
      zoom: number | null;
    }
  | {
      id: number;
      type: "remove";
      object: PdfObjectInfo;
      currentPage: number;
      scope: PageScope;
      textMode: TextRemovalMode;
    }
  | { id: number; type: "save" };

export type WorkerResponse =
  | {
      id: number;
      type: "opened";
      pageCount: number;
    }
  | {
      id: number;
      type: "rendered";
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
  | { id: number; type: "removed"; count: number }
  | { id: number; type: "saved"; data: ArrayBuffer }
  | { id: number; type: "error"; message: string };
