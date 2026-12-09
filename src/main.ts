import "./style.css";
import { PdfWorkerClient } from "./worker-client";
import type { PageScope, PdfObjectInfo, TextRemovalMode } from "./pdf-types";

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("Application root element was not found.");

const coffeeIcon = '<svg aria-hidden="true" class="size-[1em] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M4.5 9.5h11v6A4.5 4.5 0 0 1 11 20h-2a4.5 4.5 0 0 1-4.5-4.5v-6Zm11 2h2a2.5 2.5 0 1 1 0 5h-2M7 4v2m4-2v2m4-2v2" /></svg>';

app.innerHTML = `
  <main class="flex h-dvh min-h-0 flex-col overflow-hidden bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
    <header class="shrink-0 border-b border-slate-200/80 bg-white/90 backdrop-blur-xl dark:border-slate-800 dark:bg-slate-950/90">
      <div class="mx-auto flex max-w-[1800px] flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
        <div class="flex min-w-48 items-center gap-3">
          <div class="grid size-10 place-items-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/25">
            <svg aria-hidden="true" class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path stroke-linecap="round" stroke-linejoin="round" d="M7 3.75h7l4.25 4.5v12A1.75 1.75 0 0 1 16.5 22h-9A1.75 1.75 0 0 1 5.75 20.25V5.5A1.75 1.75 0 0 1 7.5 3.75Z" />
              <path stroke-linecap="round" stroke-linejoin="round" d="M14 4v5h4M8.5 14h7M8.5 17h4" />
            </svg>
          </div>
          <div>
            <h1 class="text-sm font-semibold tracking-tight sm:text-base">PDF Object Remover</h1>
            <p class="text-xs text-slate-500 dark:text-slate-400">Private, free, in-browser editing</p>
          </div>
        </div>

        <div class="ml-auto flex flex-wrap items-center justify-end gap-2">
          <input id="file-input" type="file" accept="application/pdf,.pdf" hidden />
          <button id="open-button" class="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium shadow-sm transition hover:border-slate-400 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800" type="button">
            <svg aria-hidden="true" class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 14.5v4A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-4" /></svg>
            Open PDF
          </button>
          <button id="history-button" type="button" aria-haspopup="dialog" class="rounded-xl border px-3 py-2 text-sm font-medium">History</button>
          <button id="undo-button" type="button" disabled class="rounded-xl border px-3 py-2 text-sm font-medium disabled:opacity-45">Undo</button>
          <button id="save-button" class="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-3 py-2 text-sm font-medium text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-45" type="button" disabled>
            <svg aria-hidden="true" class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v12m0 0 4.5-4.5M12 16l-4.5-4.5M5 20h14" /></svg>
            Download
          </button>
          <span class="mx-1 hidden h-8 w-px bg-slate-200 sm:block dark:bg-slate-800"></span>
          <label class="sr-only" for="theme-select">Color theme</label>
          <select id="theme-select" class="h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700 shadow-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
            <option value="system">System theme</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </div>
      </div>
    </header>

    <div class="mx-auto grid min-h-0 w-full max-w-[1800px] flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_22rem] xl:overflow-hidden">
      <section class="flex min-h-[62vh] min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 xl:min-h-0" aria-label="PDF workspace">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div class="min-w-0">
            <p class="text-xs font-medium uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500">Document preview</p>
            <p id="file-title" class="mt-0.5 truncate text-sm font-medium text-slate-700 dark:text-slate-200">No document open</p>
          </div>
          <div class="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 dark:bg-slate-800">
            <label class="text-xs font-medium text-slate-500 dark:text-slate-400" for="zoom-slider">Zoom</label>
            <input id="zoom-slider" class="w-20 accent-indigo-600 disabled:opacity-40 sm:w-24" type="range" min="10" max="500" value="100" disabled />
            <span id="zoom-value" class="min-w-10 text-right text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">Fit</span>
            <button id="fit-button" class="rounded-lg px-2 py-1 text-xs font-medium text-slate-600 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-700" type="button" disabled>Fit</button>
          </div>
        </div>

        <div class="viewer grid min-h-0 flex-1 place-items-center overflow-auto p-4 sm:p-8" id="viewer" aria-label="PDF page preview">
          <div class="max-w-sm text-center">
            <div class="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300">
              <svg aria-hidden="true" class="size-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path stroke-linecap="round" stroke-linejoin="round" d="M7 3.75h7l4.25 4.5v12A1.75 1.75 0 0 1 16.5 22h-9A1.75 1.75 0 0 1 5.75 20.25V5.5A1.75 1.75 0 0 1 7.5 3.75Z" /><path stroke-linecap="round" stroke-linejoin="round" d="M14 4v5h4M8.5 14h7M8.5 17h4" /></svg>
            </div>
            <p class="text-sm font-semibold text-slate-700 dark:text-slate-200">Start with a PDF</p>
            <p class="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">Choose a file from your device. It stays in this browser and is never uploaded.</p>
            <button id="choose-pdf-button" class="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-700" type="button">Choose PDF</button>
          </div>
        </div>

        <nav class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 dark:border-slate-800" aria-label="PDF page navigation">
          <div class="flex items-center gap-2">
            <button class="grid size-9 place-items-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800" id="previous-button" type="button" aria-label="Previous page" disabled>
              <svg aria-hidden="true" class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="m15 18-6-6 6-6" /></svg>
            </button>
            <button class="grid size-9 place-items-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800" id="next-button" type="button" aria-label="Next page" disabled>
              <svg aria-hidden="true" class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="m9 18 6-6-6-6" /></svg>
            </button>
            <label class="ml-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400" for="page-input">Page
              <input class="h-9 w-14 rounded-lg border border-slate-200 bg-white text-center text-sm font-medium text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" id="page-input" type="number" min="1" value="1" disabled />
            </label>
            <span class="text-xs tabular-nums text-slate-400 dark:text-slate-500" id="page-count">of 0</span>
          </div>
          <input class="w-28 accent-indigo-600 disabled:opacity-40 sm:w-48" id="page-slider" type="range" min="1" max="1" value="1" disabled aria-label="Page" />
        </nav>
      </section>

      <aside class="flex h-[60vh] min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 xl:h-auto" aria-label="Page objects">
        <div class="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-sm font-semibold">Page objects</h2>
            <span id="object-count" class="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">0</span>
          </div>
          <p class="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">Select an item to highlight its position.</p>
        </div>

        <div class="grid gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <label class="flex cursor-pointer items-start gap-3 text-xs leading-5 text-slate-600 dark:text-slate-300">
            <input id="all-pages" class="mt-0.5 size-4 accent-indigo-600" type="checkbox" checked />
            <span><span class="block font-medium text-slate-700 dark:text-slate-200">Apply across pages</span><span class="text-slate-500 dark:text-slate-400">Remove matching items throughout the PDF</span></span>
          </label>
          <label class="flex cursor-pointer items-start gap-3 text-xs leading-5 text-slate-600 dark:text-slate-300">
            <input id="text-by-location" class="mt-0.5 size-4 accent-indigo-600" type="checkbox" checked />
            <span><span class="block font-medium text-slate-700 dark:text-slate-200">Match text by location</span><span class="text-slate-500 dark:text-slate-400">Turn off to remove the text everywhere</span></span>
          </label>
        </div>

        <div class="mx-4 mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-100">
          Image and vector removal uses bounding-box redaction. Overlapping content may also be removed.
        </div>
        <ul class="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-4 py-3" id="object-list"></ul>
      </aside>
    </div>

    <footer class="mx-auto flex w-full max-w-[1800px] shrink-0 flex-wrap items-center justify-between gap-2 px-4 pb-4 text-xs text-slate-500 sm:px-6 dark:text-slate-400">
      <p class="flex items-center gap-2"><span class="size-2 rounded-full bg-emerald-500"></span><span id="status" role="status" aria-live="polite">Ready. Select a PDF from your device.</span></p>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p class="hidden sm:block">Your documents stay on this device</p>
        <button id="install-app" type="button" class="font-medium hover:underline" hidden>Install app</button>
        <button id="shortcuts-button" type="button" aria-haspopup="dialog" class="font-medium hover:underline">Keyboard shortcuts</button>
        <a class="transition hover:text-indigo-600 dark:hover:text-indigo-300" href="https://github.com/ojczeo" target="_blank" rel="noopener noreferrer">GitHub: @ojczeo</a>
        <a class="transition hover:text-indigo-600 dark:hover:text-indigo-300" href="https://github.com/ojczeo/pdf-object-remover-web" target="_blank" rel="noopener noreferrer">Project on GitHub</a>
        <a class="inline-flex items-center gap-1.5 font-medium text-indigo-600 transition hover:text-indigo-700 dark:text-indigo-300 dark:hover:text-indigo-200" href="https://buymeacoffee.com/codelaborer" target="_blank" rel="noopener noreferrer">${coffeeIcon} Buy me a coffee</a>
      </div>
    </footer>

    <dialog id="history-dialog" aria-labelledby="history-title" class="m-auto max-h-[80vh] w-[min(90vw,32rem)] rounded-2xl bg-white p-6 text-slate-900 shadow-2xl backdrop:bg-slate-950/60 dark:bg-slate-900 dark:text-slate-100">
      <h2 id="history-title" class="text-lg font-semibold">Removal history</h2>
      <p id="history-empty" class="my-4 text-sm">No removals to show.</p>
      <ol id="history-list" class="my-4 max-h-[50vh] space-y-2 overflow-auto"></ol>
      <form method="dialog" class="text-right"><button class="rounded-lg border px-3 py-1.5">Close</button></form>
    </dialog>
    <dialog id="preview-dialog" aria-labelledby="preview-title" class="m-auto max-h-[85vh] max-w-[90vw] rounded-2xl bg-white p-5 text-slate-900 shadow-2xl backdrop:bg-slate-950/60 dark:bg-slate-900 dark:text-slate-100">
      <h2 id="preview-title" class="mb-3 text-lg font-semibold">Before removal</h2>
      <div id="preview-content" aria-live="polite"></div>
      <form method="dialog" class="mt-4 text-right"><button class="rounded-lg border px-3 py-1.5">Close</button></form>
    </dialog>
    <dialog id="shortcuts-dialog" aria-labelledby="shortcuts-title" class="m-auto w-[min(90vw,26rem)] rounded-2xl bg-white p-6 text-slate-900 shadow-2xl backdrop:bg-slate-950/60 dark:bg-slate-900 dark:text-slate-100">
      <h2 id="shortcuts-title" class="text-lg font-semibold">Keyboard shortcuts</h2>
      <dl class="my-4 grid grid-cols-[1fr_auto] gap-x-4 gap-y-3 text-sm">
        <dt>Open PDF</dt><dd><kbd>Ctrl+O</kbd> / <kbd>⌘O</kbd></dd>
        <dt>Removal history</dt><dd><kbd>Ctrl+H</kbd> / <kbd>⌘H</kbd></dd>
        <dt>Zoom in / out</dt><dd>Ctrl or ⌘ with + / −</dd>
        <dt>Fit page</dt><dd><kbd>Ctrl+0</kbd> / <kbd>⌘0</kbd></dd>
        <dt>Undo last removal</dt><dd><kbd>Ctrl+Z</kbd> / <kbd>⌘Z</kbd></dd>
        <dt>Download edited PDF</dt><dd><kbd>Ctrl+S</kbd> / <kbd>⌘S</kbd></dd>
        <dt>Previous / next page</dt><dd><kbd>←</kbd> / <kbd>→</kbd></dd>
        <dt>Previous / next object</dt><dd><kbd>↑</kbd> / <kbd>↓</kbd></dd>
        <dt>Delete selected object</dt><dd><kbd>Delete</kbd> / <kbd>Backspace</kbd></dd>
      </dl>
      <p class="mb-2 text-sm standalone-shortcuts" hidden>In the installed app, you can also press O, S, Z, H, +, − or 0 without Ctrl or ⌘.</p>
      <p class="text-sm">Over the preview, pinch or hold Ctrl or ⌘ and scroll to zoom.</p>
      <form method="dialog" class="mt-5 text-right"><button class="rounded-lg border px-3 py-1.5">Close</button></form>
    </dialog>

    <dialog id="support-dialog" class="m-auto w-[min(90vw,28rem)] rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" aria-labelledby="support-title" aria-describedby="support-description">
      <div class="p-6">
        <div class="mb-4 grid size-12 text-2xl place-items-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300" aria-hidden="true">
          ${coffeeIcon}
        </div>
        <h2 id="support-title" class="text-lg font-semibold tracking-tight">Support this project</h2>
        <p id="support-description" class="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">If PDF Object Remover was useful, you can support its development with a coffee. Either button downloads your PDF.</p>
        <label class="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" id="skip-support"> Don’t show it anymore</label>
        <div class="mt-6 flex flex-wrap justify-end gap-3">
          <button id="support-dismiss" class="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium transition hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800" type="button">Maybe later</button>
          <a id="support-coffee" class="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-400" href="https://buymeacoffee.com/codelaborer" target="_blank" rel="noopener noreferrer">${coffeeIcon} Buy me a coffee</a>
        </div>
      </div>
    </dialog>
  </main>
`;

const elements = {
  undoButton: get<HTMLButtonElement>("#undo-button"),
  openButton: get<HTMLButtonElement>("#open-button"),
  choosePdfButton: get<HTMLButtonElement>("#choose-pdf-button"),
  fileInput: get<HTMLInputElement>("#file-input"),
  zoomSlider: get<HTMLInputElement>("#zoom-slider"),
  zoomValue: get<HTMLSpanElement>("#zoom-value"),
  fitButton: get<HTMLButtonElement>("#fit-button"),
  saveButton: get<HTMLButtonElement>("#save-button"),
  viewer: get<HTMLDivElement>("#viewer"),
  fileTitle: get<HTMLParagraphElement>("#file-title"),
  themeSelect: get<HTMLSelectElement>("#theme-select"),
  objectList: get<HTMLUListElement>("#object-list"),
  objectCount: get<HTMLSpanElement>("#object-count"),
  allPages: get<HTMLInputElement>("#all-pages"),
  textByLocation: get<HTMLInputElement>("#text-by-location"),
  previousButton: get<HTMLButtonElement>("#previous-button"),
  nextButton: get<HTMLButtonElement>("#next-button"),
  pageInput: get<HTMLInputElement>("#page-input"),
  pageCount: get<HTMLSpanElement>("#page-count"),
  pageSlider: get<HTMLInputElement>("#page-slider"),
  status: get<HTMLElement>("#status"),
  supportDialog: get<HTMLDialogElement>("#support-dialog"),
  supportDismissButton: get<HTMLButtonElement>("#support-dismiss"),
};

let client: PdfWorkerClient | undefined;
let fileName = "";
let pageIndex = 0;
let pageCount = 0;
interface RemovalEntry {
  snapshot: ArrayBuffer;
  object: PdfObjectInfo;
  page: number;
  count: number;
  scope: PageScope;
  textMode: TextRemovalMode;
}
const undoHistory: RemovalEntry[] = [];
let selectedObject: PdfObjectInfo | undefined;
let manualZoom: number | null = null;
let renderedPage: HTMLDivElement | undefined;
let imageUrl: string | undefined;
let renderedPageX = 0;
let renderedPageY = 0;
let renderedPageWidth = 0;
let renderedPageHeight = 0;
let dragOrigin: { x: number; y: number; left: number; top: number } | undefined;
let fileDragDepth = 0;
let isBusy = false;
type ThemePreference = "system" | "light" | "dark";
let themePreference: ThemePreference = "system";
const darkModePreference = window.matchMedia("(prefers-color-scheme: dark)");

const standaloneMode = window.matchMedia("(display-mode: standalone)");
const standaloneHelp = get<HTMLElement>(".standalone-shortcuts");
standaloneHelp.hidden = !standaloneMode.matches;
standaloneMode.addEventListener("change", () => { standaloneHelp.hidden = !standaloneMode.matches; });

const shortcutsDialog = get<HTMLDialogElement>("#shortcuts-dialog");
get<HTMLButtonElement>("#shortcuts-button").addEventListener("click", () => shortcutsDialog.showModal());

const historyDialog = get<HTMLDialogElement>("#history-dialog");
const previewDialog = get<HTMLDialogElement>("#preview-dialog");
async function previewRemoval(entry: RemovalEntry) {
  const content = get<HTMLElement>("#preview-content");
  content.textContent = "Loading preview…";
  previewDialog.showModal();
  const reader = new PdfWorkerClient();
  let closed = false;
  previewDialog.addEventListener("close", () => {
    closed = true;
    reader.destroy();
    content.replaceChildren();
  }, { once: true });
  try {
    await reader.open(entry.snapshot.slice(0));
    const page = await reader.render(entry.page - 1, 1800, 1800, null);
    const bitmap = await createImageBitmap(new Blob([page.image], { type: "image/png" }));
    try {
      if (closed) return;
      const [x0, y0, x1, y1] = entry.object.bbox;
      const sx = bitmap.width / page.pageWidth;
      const sy = bitmap.height / page.pageHeight;
      const left = Math.max(0, Math.floor((x0 - page.pageX) * sx) - 3);
      const top = Math.max(0, Math.floor((y0 - page.pageY) * sy) - 3);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.min(bitmap.width, Math.ceil((x1 - page.pageX) * sx) + 3) - left);
      canvas.height = Math.max(1, Math.min(bitmap.height, Math.ceil((y1 - page.pageY) * sy) + 3) - top);
      canvas.className = "max-h-[60vh] max-w-full object-contain";
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", `Page ${entry.page}: ${entry.object.content || entry.object.details}`);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas unavailable.");
      context.drawImage(bitmap, -left, -top);
      content.replaceChildren(canvas);
    } finally {
      bitmap.close();
    }
  } catch (error) {
    if (!closed) content.textContent = `Could not display preview: ${errorMessage(error)}`;
  }
}
function showHistory() {
  const list = get<HTMLOListElement>("#history-list");
  list.replaceChildren();
  get<HTMLElement>("#history-empty").hidden = undoHistory.length > 0;
  for (const entry of undoHistory.slice().reverse()) {
    const item = document.createElement("li");
    const details = document.createElement("details");
    const title = document.createElement("summary");
    title.className = "cursor-pointer break-words font-medium";
    title.textContent = `Page ${entry.page} · ${entry.object.content || entry.object.type}`;
    const info = document.createElement("p");
    info.className = "my-2 break-words text-sm";
    info.textContent = `${entry.object.details} · Bounds: ${formatRect(entry.object.bbox)} · ${entry.count} removed (${entry.scope === "document" ? "all pages" : "current page"}).`;
    details.append(title, info);
    const undo = document.createElement("button");
    undo.type = "button";
    undo.textContent = "Undo";
    undo.className = "shrink-0 rounded-lg border px-3 py-1 text-sm disabled:opacity-45";
    undo.disabled = isBusy;
    undo.setAttribute("aria-label", `Undo removal: ${title.textContent}`);
    undo.addEventListener("click", () => void undoRemoval(entry));
    item.className = "flex items-start justify-between gap-3";
    const preview = document.createElement("button");
    preview.type = "button";
    preview.textContent = "Preview";
    preview.className = undo.className;
    preview.addEventListener("click", () => void previewRemoval(entry));
    details.className = "min-w-0 flex-1";
    item.append(details, preview, undo);
    list.append(item);
  }
  if (!historyDialog.open) historyDialog.showModal();
}
get<HTMLButtonElement>("#history-button").addEventListener("click", showHistory);

window.addEventListener("keydown", (event) => {
  if (previewDialog.open || shortcutsDialog.open || elements.supportDialog.open) return;
  if (event.defaultPrevented || event.isComposing || event.altKey || (event.ctrlKey && event.metaKey)) return;
  const target = event.target;
  const editing = target instanceof HTMLElement && (target.isContentEditable ||
    target.closest('textarea, input:not([type="checkbox"]):not([type="range"]):not([type="button"])'));
  // Standalone Chrome may consume system shortcuts before dispatching keydown.
  // Provide unmodified equivalents there, but never while entering form data.
  const modified = event.metaKey || event.ctrlKey;
  const standaloneKey = !modified && !editing && !(target instanceof HTMLSelectElement) && standaloneMode.matches;
  const command = modified || standaloneKey;
  const key = event.key.toLowerCase();
  if (command && client && !isBusy && !historyDialog.open) {
    const zoomIn = event.key === "+" || event.key === "=";
    if (zoomIn || event.key === "-" || event.key === "0") {
      event.preventDefault();
      if (event.key === "0") elements.fitButton.click();
      else applyGestureZoom(Number(elements.zoomSlider.value) / 100 * (zoomIn ? 1.2 : 1 / 1.2));
      return;
    }
  }
  if (event.shiftKey) return;
  const undoShortcut = command && key === "z";
  if (historyDialog.open && !undoShortcut) return;
  if (command && key === "h") {
    event.preventDefault();
    if (!event.repeat) showHistory();
    return;
  }
  if (command && key === "o") {
    event.preventDefault();
    if (!isBusy && !event.repeat) elements.fileInput.click();
    return;
  }
  if (command && key === "s" && client) {
    event.preventDefault();
    if (!isBusy && !event.repeat && !elements.supportDialog.open) requestDownload();
    return;
  }
  if (editing) return;
  if (undoShortcut && undoHistory.length) {
    event.preventDefault();
    if (!event.repeat) void undoRemoval();
    return;
  }
  if (event.ctrlKey || event.metaKey || isBusy || !client || elements.supportDialog.open) return;
  if (target instanceof HTMLElement && target.closest('input[type="range"], select') &&
      event.key.startsWith("Arrow")) return;
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    void goToPage(pageIndex + (event.key === "ArrowRight" ? 1 : -1));
  } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    const buttons = Array.from(elements.objectList.querySelectorAll<HTMLButtonElement>("button[aria-pressed]"));
    if (!buttons.length) return;
    event.preventDefault();
    const index = buttons.findIndex((button) => button.getAttribute("aria-pressed") === "true");
    const next = event.key === "ArrowDown"
      ? (index + 1) % buttons.length
      : index <= 0 ? buttons.length - 1 : index - 1;
    buttons[next].click();
    buttons[next].focus();
    buttons[next].scrollIntoView({ block: "nearest" });
  } else if ((event.key === "Delete" || event.key === "Backspace") && selectedObject) {
    event.preventDefault();
    if (!event.repeat) void deleteSelectedObject();
  }
}, { capture: true });

elements.openButton.addEventListener("click", () => elements.fileInput.click());
elements.choosePdfButton.addEventListener("click", () => elements.fileInput.click());
elements.fileInput.addEventListener("change", () => void openSelectedFile());
const skipSupport = get<HTMLInputElement>("#skip-support");
const skipSupportKey = "pdf-object-remover-skip-support";
try {
  skipSupport.checked = localStorage.getItem(skipSupportKey) === "true";
} catch {
  // The checkbox still works for this session when storage is unavailable.
}
skipSupport.addEventListener("change", () => {
  try {
    localStorage.setItem(skipSupportKey, String(skipSupport.checked));
  } catch {
    // Keep using the in-memory checkbox state.
  }
});

function requestDownload() {
  if (!client || isBusy) return;
  if (skipSupport.checked) void downloadPdf();
  else elements.supportDialog.showModal();
}

elements.undoButton.addEventListener("click", () => void undoRemoval());
elements.saveButton.addEventListener("click", requestDownload);
function confirmDownload() {
  elements.supportDialog.close();
  void downloadPdf();
}
elements.supportDismissButton.addEventListener("click", confirmDownload);
get<HTMLAnchorElement>("#support-coffee").addEventListener("click", confirmDownload);
elements.previousButton.addEventListener("click", () => void goToPage(pageIndex - 1));
elements.nextButton.addEventListener("click", () => void goToPage(pageIndex + 1));
elements.pageInput.addEventListener("change", () => {
  void goToPage(Number(elements.pageInput.value) - 1);
});
elements.themeSelect.addEventListener("change", () => {
  const preference = elements.themeSelect.value;
  if (!isThemePreference(preference)) return;
  themePreference = preference;
  applyTheme();
  try {
    if (preference === "system") {
      localStorage.removeItem("pdf-object-remover-theme");
    } else {
      localStorage.setItem("pdf-object-remover-theme", preference);
    }
  } catch (error) {
    setStatus(`Theme changed, but could not save the preference: ${errorMessage(error)}`);
  }
});
darkModePreference.addEventListener("change", () => {
  if (themePreference === "system") applyTheme();
});
elements.pageSlider.addEventListener("input", () => {
  void goToPage(Number(elements.pageSlider.value) - 1);
});
let gestureRenderPending = false;
let gestureRenderActive = false;
async function renderGestureZoom() {
  gestureRenderPending = true;
  if (gestureRenderActive) return;
  gestureRenderActive = true;
  while (gestureRenderPending) {
    gestureRenderPending = false;
    await renderCurrentPage();
  }
  gestureRenderActive = false;
}

function applyGestureZoom(scale: number) {
  const percent = Math.min(500, Math.max(10, Math.round(scale * 100)));
  if (!Number.isFinite(percent) || percent / 100 === manualZoom) return;
  manualZoom = percent / 100;
  elements.zoomSlider.value = String(percent);
  void renderGestureZoom();
}

let pinchStartZoom: number | null = null;
elements.viewer.addEventListener("wheel", (event) => {
  if (!(event.ctrlKey || event.metaKey) || !client || isBusy) return;
  event.preventDefault();
  if (pinchStartZoom !== null) return;
  const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? elements.viewer.clientHeight : 1);
  applyGestureZoom(Number(elements.zoomSlider.value) / 100 * Math.exp(-delta / 100));
}, { passive: false });

// Safari reports trackpad pinches as gesture events with a cumulative scale.
elements.viewer.addEventListener("gesturestart", (event) => {
  if (!client || isBusy) return;
  event.preventDefault();
  pinchStartZoom = Number(elements.zoomSlider.value) / 100;
}, { passive: false });
elements.viewer.addEventListener("gesturechange", (event) => {
  if (pinchStartZoom === null || isBusy) return;
  event.preventDefault();
  applyGestureZoom(pinchStartZoom * (event as Event & { scale: number }).scale);
}, { passive: false });
elements.viewer.addEventListener("gestureend", () => { pinchStartZoom = null; });

elements.zoomSlider.addEventListener("input", () => {
  manualZoom = Number(elements.zoomSlider.value) / 100;
  void renderCurrentPage();
});
elements.fitButton.addEventListener("click", () => {
  manualZoom = null;
  elements.zoomValue.textContent = "Fit";
  void renderCurrentPage();
});
window.addEventListener("resize", () => {
  if (client && manualZoom === null) void renderCurrentPage();
});
window.addEventListener("dragenter", (event) => {
  if (!isFileDrag(event)) return;
  event.preventDefault();
  fileDragDepth += 1;
  elements.viewer.classList.add("dragover");
});
window.addEventListener("dragover", (event) => {
  if (!isFileDrag(event)) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
});
window.addEventListener("dragleave", (event) => {
  if (!isFileDrag(event)) return;
  fileDragDepth = Math.max(0, fileDragDepth - 1);
  if (fileDragDepth === 0) elements.viewer.classList.remove("dragover");
});
window.addEventListener("drop", (event) => {
  if (!isFileDrag(event)) return;
  event.preventDefault();
  fileDragDepth = 0;
  elements.viewer.classList.remove("dragover");
  const file = Array.from(event.dataTransfer?.files ?? []).find(isPdfFile);
  if (!file) {
    setStatus("Drop a PDF file to open.");
    return;
  }
  void openPdfFile(file);
});
elements.viewer.addEventListener("pointerdown", (event) => {
  if (
    manualZoom === null ||
    !(event.target instanceof Element) ||
    !event.target.closest(".page-frame")
  ) {
    return;
  }
  dragOrigin = {
    x: event.clientX,
    y: event.clientY,
    left: elements.viewer.scrollLeft,
    top: elements.viewer.scrollTop,
  };
  elements.viewer.setPointerCapture(event.pointerId);
});
elements.viewer.addEventListener("pointermove", (event) => {
  if (!dragOrigin) return;
  elements.viewer.scrollLeft = dragOrigin.left - (event.clientX - dragOrigin.x);
  elements.viewer.scrollTop = dragOrigin.top - (event.clientY - dragOrigin.y);
});
elements.viewer.addEventListener("pointerup", () => {
  dragOrigin = undefined;
});
elements.viewer.addEventListener("pointercancel", () => {
  dragOrigin = undefined;
});
initializeTheme();

function get<T extends Element>(selector: string): T {
  const element = app?.querySelector<T>(selector);
  if (!element) throw new Error(`Missing interface element: ${selector}`);
  return element;
}

async function openSelectedFile() {
  const file = elements.fileInput.files?.[0];
  if (!file) return;
  await openPdfFile(file);
}

async function openPdfFile(file: File) {
  if (isBusy) return;
  if (!isPdfFile(file)) {
    setStatus("Choose a PDF file.");
    elements.fileInput.value = "";
    return;
  }

  setBusy(true, "Reading PDF locally…");
  let nextClient: PdfWorkerClient | undefined;
  try {
    setStatus("Starting the local PDF engine…");
    nextClient = new PdfWorkerClient();
    const data = await file.arrayBuffer();
    setStatus("Opening PDF locally…");
    const result = await nextClient.open(data);
    client?.destroy();
    client = nextClient;
    undoHistory.length = 0;
    nextClient = undefined;
    fileName = file.name;
    elements.fileTitle.textContent = file.name;
    pageCount = result.pageCount;
    pageIndex = 0;
    selectedObject = undefined;
    manualZoom = null;
    elements.saveButton.disabled = false;
    elements.zoomSlider.disabled = false;
    elements.fitButton.disabled = false;
    elements.pageInput.disabled = false;
    elements.pageSlider.disabled = false;
    elements.pageSlider.max = String(pageCount);
    elements.pageInput.max = String(pageCount);
    updateNavigation();
    setStatus("Rendering the first page…");
    await renderCurrentPage();
    setStatus(`Loaded ${file.name}. The document was processed in this browser.`);
  } catch (error) {
    nextClient?.destroy();
    setStatus(`Could not open PDF: ${errorMessage(error)}`);
  } finally {
    setBusy(false);
    elements.fileInput.value = "";
  }
}

async function renderCurrentPage() {
  if (!client) return;
  try {
    const result = await client.render(
      pageIndex,
      Math.max(elements.viewer.clientWidth - 36, 1),
      Math.max(elements.viewer.clientHeight - 36, 1),
      manualZoom,
    );
    pageCount = result.pageCount;
    renderedPageX = result.pageX;
    renderedPageY = result.pageY;
    renderedPageWidth = result.pageWidth;
    renderedPageHeight = result.pageHeight;
    renderImage(result.image, result.pageWidth * result.zoom, result.pageHeight * result.zoom);
    renderObjectList(result.objects);
    elements.zoomValue.textContent = `${Math.round(result.zoom * 100)}%`;
    if (manualZoom === null) {
      elements.zoomSlider.value = String(
        Math.min(500, Math.max(10, Math.round(result.zoom * 100))),
      );
    }
    updateNavigation();
  } catch (error) {
    setStatus(`Could not render page: ${errorMessage(error)}`);
  }
}

function renderImage(image: ArrayBuffer, width: number, height: number) {
  if (imageUrl) URL.revokeObjectURL(imageUrl);
  const url = URL.createObjectURL(new Blob([image], { type: "image/png" }));
  imageUrl = url;
  const frame = document.createElement("div");
  frame.className = "page-frame";
  frame.style.width = `${width}px`;
  frame.style.aspectRatio = `${width} / ${height}`;
  elements.viewer.classList.toggle("manual-zoom", manualZoom !== null);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot display the PDF preview.");
  const imageElement = new Image();
  imageElement.onload = () => {
    context.drawImage(imageElement, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    if (imageUrl === url) imageUrl = undefined;
  };
  imageElement.onerror = () => {
    URL.revokeObjectURL(url);
    if (imageUrl === url) imageUrl = undefined;
    setStatus("Could not display the rendered PDF page.");
  };
  imageElement.src = url;
  frame.append(canvas);
  elements.viewer.replaceChildren(frame);
  renderedPage = frame;
}

function renderObjectList(objects: PdfObjectInfo[]) {
  elements.objectList.replaceChildren();
  elements.objectCount.textContent = String(objects.length);
  selectedObject = undefined;

  if (!objects.length) {
    const empty = document.createElement("li");
    empty.className = "text-xs leading-5 text-slate-500 dark:text-slate-400";
    empty.textContent = "No supported objects were detected on this page.";
    elements.objectList.append(empty);
    return;
  }

  for (const object of objects) {
    const row = document.createElement("li");
    row.className = "relative flex min-w-0";
    const button = document.createElement("button");
    button.type = "button";
    // Extraction IDs are renumbered when a preceding object is removed.
    button.dataset.objectKey = JSON.stringify([object.type, object.bbox, object.content]);
    button.className =
      "grid min-w-0 flex-1 gap-1 rounded-lg border border-slate-200 bg-white p-2 aria-pressed:pr-11 text-left transition hover:bg-slate-50 aria-pressed:border-blue-500 aria-pressed:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800 dark:aria-pressed:bg-blue-950";
    button.setAttribute("aria-pressed", "false");
    const title = document.createElement("span");
    title.className = "text-sm font-semibold text-slate-800 dark:text-slate-100";
    title.textContent = object.type[0].toUpperCase() + object.type.slice(1);
    const details = document.createElement("span");
    details.className = "break-words text-xs leading-5 text-slate-500 dark:text-slate-400";
    details.textContent =
      object.type === "text" ? object.details : `${object.details} · ${formatRect(object.bbox)}`;
    button.append(title, details);
    const deleteObjectButton = document.createElement("button");
    deleteObjectButton.type = "button";
    deleteObjectButton.className =
      "object-delete absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-md border border-red-200 bg-red-50 text-red-700 transition hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-red-600 dark:border-red-900/70 dark:bg-red-950/30 dark:text-red-300 dark:hover:bg-red-950/60";
    deleteObjectButton.setAttribute("aria-label", `Delete ${object.type} object`);
    deleteObjectButton.title = "Delete selected object (Delete)";
    deleteObjectButton.hidden = true;
    deleteObjectButton.innerHTML =
      '<svg aria-hidden="true" class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>';
    deleteObjectButton.addEventListener("click", () => void deleteSelectedObject());
    button.addEventListener("click", () => selectObject(object, button, deleteObjectButton));
    row.append(button, deleteObjectButton);
    elements.objectList.append(row);
  }
}

function selectObject(
  object: PdfObjectInfo,
  button: HTMLButtonElement,
  deleteObjectButton: HTMLButtonElement,
) {
  elements.objectList
    .querySelectorAll<HTMLButtonElement>("button")
    .forEach((item) => {
      if (!item.classList.contains("object-delete")) {
        item.setAttribute("aria-pressed", String(item === button));
      }
    });
  elements.objectList
    .querySelectorAll<HTMLButtonElement>(".object-delete")
    .forEach((item) => {
      item.hidden = item !== deleteObjectButton;
    });
  selectedObject = object;
  deleteObjectButton.hidden = false;

  if (!renderedPage) return;
  renderedPage.querySelector(".highlight")?.remove();
  const [x0, y0, x1, y1] = object.bbox;
  const scaleX = renderedPage.clientWidth / Math.max(renderedPageWidth, 1);
  const scaleY = renderedPage.clientHeight / Math.max(renderedPageHeight, 1);
  const highlight = document.createElement("div");
  highlight.className = "highlight";
  highlight.style.left = `${(x0 - renderedPageX) * scaleX}px`;
  highlight.style.top = `${(y0 - renderedPageY) * scaleY}px`;
  highlight.style.width = `${Math.max(1, (x1 - x0) * scaleX)}px`;
  highlight.style.height = `${Math.max(1, (y1 - y0) * scaleY)}px`;
  renderedPage.append(highlight);
}

async function deleteSelectedObject() {
  if (!client || !selectedObject || isBusy) return;
  const scope = elements.allPages.checked ? "document" : "page";
  const scopeText = scope === "document" ? "all pages" : "the current page";
  const description =
    selectedObject.type === "text"
      ? `Remove "${selectedObject.content}" from ${scopeText}?`
      : `Remove the selected ${selectedObject.type} region from ${scopeText}?\n\nContent overlapping its bounding box may also be removed.`;
  if (!window.confirm(description)) return;

  setBusy(true, "Removing selected content…");
  try {
    const target = selectedObject;
    const sourcePage = pageIndex;
    const buttons = Array.from(elements.objectList.querySelectorAll<HTMLButtonElement>("button[data-object-key]"));
    const index = buttons.findIndex(button => button.getAttribute("aria-pressed") === "true");
    const successorKeys = [...buttons.slice(index + 1), ...buttons.slice(0, index)]
      .map(button => button.dataset.objectKey);
    const textMode = elements.textByLocation.checked ? "location" : "content";
    const snapshot = await client.save();
    const result = await client.remove(
      target,
      sourcePage,
      scope,
      textMode,
    );
    if (result.count > 0) {
      undoHistory.push({ snapshot: snapshot.data, object: target, page: sourcePage + 1, count: result.count, scope, textMode });
      await renderCurrentPage();
      const remaining = Array.from(elements.objectList.querySelectorAll<HTMLButtonElement>("button[data-object-key]"));
      if (remaining.length && !remaining.includes(buttons[index]) && pageIndex === sourcePage) {
        const byKey = new Map(remaining.map(button => [button.dataset.objectKey, button]));
        const nextKey = successorKeys.find(key => byKey.has(key));
        const next = byKey.get(nextKey) ?? remaining[0];
        next.click();
        next.focus();
        next.scrollIntoView({ block: "nearest" });
      }
    }
    setStatus(
      result.count
        ? `Removed ${result.count} matching object(s). Download the edited PDF to keep the changes.`
        : "No matching object was found in the selected scope.",
    );
  } catch (error) {
    setStatus(`Could not remove the selected content: ${errorMessage(error)}`);
  } finally {
    setBusy(false);
  }
}

async function undoRemoval(entry = undoHistory.at(-1)) {
  if (!client || !entry || isBusy) return;
  const index = undoHistory.indexOf(entry);
  if (index < 0) return;
  setBusy(true, "Restoring selected removal…");
  let rebuilt: PdfWorkerClient | undefined;
  try {
    // Replay later removals separately so a failure cannot alter the active PDF.
    rebuilt = new PdfWorkerClient();
    await rebuilt.open(entry.snapshot.slice(0));
    const remaining: RemovalEntry[] = [];
    for (const later of undoHistory.slice(index + 1)) {
      const snapshot = await rebuilt.save();
      const { count } = await rebuilt.remove(later.object, later.page - 1, later.scope, later.textMode);
      if (count) remaining.push({ ...later, snapshot: snapshot.data, count });
    }
    client.destroy();
    client = rebuilt;
    rebuilt = undefined;
    undoHistory.length = index;
    for (const later of remaining) undoHistory.push(later);
    await renderCurrentPage();
    setStatus("Selected removal undone.");
  } catch (error) {
    setStatus(`Could not undo removal: ${errorMessage(error)}`);
  } finally {
    rebuilt?.destroy();
    setBusy(false);
  }
}

async function downloadPdf() {
  if (!client) return;
  setBusy(true, "Preparing edited PDF locally…");
  try {
    const result = await client.save();
    const blob = new Blob([result.data], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = editedFileName(fileName);
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(`Downloaded ${link.download}. Your original file was not overwritten.`);
  } catch (error) {
    setStatus(`Could not save edited PDF: ${errorMessage(error)}`);
  } finally {
    setBusy(false);
  }
}

async function goToPage(nextPageIndex: number) {
  if (!client || !Number.isInteger(nextPageIndex)) return;
  if (nextPageIndex < 0 || nextPageIndex >= pageCount) {
    updateNavigation();
    return;
  }
  pageIndex = nextPageIndex;
  updateNavigation();
  await renderCurrentPage();
}

function updateNavigation() {
  elements.pageCount.textContent = `of ${pageCount}`;
  elements.pageInput.value = String(pageIndex + 1);
  elements.pageSlider.value = String(pageIndex + 1);
  elements.previousButton.disabled = !client || pageIndex === 0;
  elements.nextButton.disabled = !client || pageIndex >= pageCount - 1;
}

function setBusy(nextBusy: boolean, message?: string) {
  isBusy = nextBusy;
  elements.openButton.disabled = nextBusy;
  elements.choosePdfButton.disabled = nextBusy;
  elements.fileInput.disabled = nextBusy;
  elements.allPages.disabled = nextBusy;
  elements.textByLocation.disabled = nextBusy;
  elements.zoomSlider.disabled = nextBusy || !client;
  elements.fitButton.disabled = nextBusy || !client;
  elements.undoButton.disabled = nextBusy || !undoHistory.length;
  elements.saveButton.disabled = nextBusy || !client;
  elements.objectList
    .querySelectorAll<HTMLButtonElement>(".object-delete")
    .forEach((button) => {
      button.disabled = nextBusy;
    });
  elements.previousButton.disabled = nextBusy || !client || pageIndex === 0;
  elements.nextButton.disabled = nextBusy || !client || pageIndex >= pageCount - 1;
  elements.pageInput.disabled = nextBusy || !client;
  elements.pageSlider.disabled = nextBusy || !client;
  if (historyDialog.open) showHistory();
  if (message) setStatus(message);
}

function isFileDrag(event: DragEvent) {
  return Array.from(event.dataTransfer?.types ?? []).includes("Files");
}

function isPdfFile(file: File) {
  return (
    file.type === "application/pdf" ||
    file.name.toLowerCase().endsWith(".pdf")
  );
}

function setStatus(message: string) {
  elements.status.textContent = message;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function formatRect([x0, y0, x1, y1]: PdfObjectInfo["bbox"]) {
  return `x ${Math.round(x0)}, y ${Math.round(y0)}, ${Math.round(x1 - x0)} × ${Math.round(y1 - y0)} pt`;
}

function editedFileName(name: string) {
  const stem = name.toLowerCase().endsWith(".pdf") ? name.slice(0, -4) : name;
  return `${stem}.edited.pdf`;
}

function initializeTheme() {
  try {
    const savedPreference = localStorage.getItem("pdf-object-remover-theme");
    if (isThemePreference(savedPreference)) themePreference = savedPreference;
  } catch (error) {
    setStatus(
      `Using the system theme; could not read the saved preference: ${errorMessage(error)}`,
    );
  }
  elements.themeSelect.value = themePreference;
  applyTheme();
}

function isThemePreference(value: string | null): value is ThemePreference {
  return value === "system" || value === "light" || value === "dark";
}

function applyTheme() {
  const isDark =
    themePreference === "dark" ||
    (themePreference === "system" && darkModePreference.matches);
  document.documentElement.classList.toggle("dark", isDark);
}

window.addEventListener("beforeunload", () => {
  client?.destroy();
  if (imageUrl) URL.revokeObjectURL(imageUrl);
});

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

const installButton = get<HTMLButtonElement>("#install-app");
let installPrompt: InstallPromptEvent | undefined;
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  installPrompt = event as InstallPromptEvent;
  installButton.hidden = false;
});
installButton.addEventListener("click", async () => {
  const prompt = installPrompt;
  installPrompt = undefined;
  installButton.hidden = true;
  await prompt?.prompt();
});
window.addEventListener("appinstalled", () => {
  installPrompt = undefined;
  installButton.hidden = true;
});

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").then(() => navigator.serviceWorker.ready).then(() => {
    if (!client && !isBusy) setStatus("Ready for offline use. Select a PDF from your device.");
  }).catch(() => {
    if (!client && !isBusy) setStatus("Offline mode unavailable. You can still open a PDF.");
  });
}
