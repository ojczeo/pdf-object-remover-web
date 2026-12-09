import "./style.css";
import { PdfWorkerClient } from "./worker-client";
import { RemovalHistory, type RemovalEntry } from "./removal-history";
import type { PdfObjectInfo } from "./pdf-types";

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("Application root element was not found.");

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
const history = new RemovalHistory();
const undoHistory = history.entries;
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
    await history.restoreBefore(reader, entry);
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
  if (event.defaultPrevented || event.isComposing || event.altKey) return;
  if ((event.metaKey || event.ctrlKey) && client && !isBusy && !historyDialog.open) {
    const zoomIn = event.key === "+" || event.key === "=";
    if (zoomIn || event.key === "-" || event.key === "0") {
      event.preventDefault();
      if (event.key === "0") elements.fitButton.click();
      else applyGestureZoom(Number(elements.zoomSlider.value) / 100 * (zoomIn ? 1.2 : 1 / 1.2));
      return;
    }
  }
  if (event.shiftKey) return;
  const undoShortcut = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z";
  if (historyDialog.open && !undoShortcut) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "h") {
    event.preventDefault();
    if (!event.repeat) showHistory();
    return;
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "o") {
    event.preventDefault();
    if (!event.repeat) elements.openButton.click();
    return;
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s" && client) {
    event.preventDefault();
    if (!event.repeat) elements.saveButton.click();
    return;
  }
  const target = event.target;
  const editing = target instanceof HTMLElement && (target.isContentEditable ||
    target.closest('textarea, input:not([type="checkbox"]):not([type="range"]):not([type="button"])'));
  if (editing) return;
  if (undoShortcut && undoHistory.length) {
    event.preventDefault();
    if (!event.repeat) elements.undoButton.click();
    return;
  }
  if (event.ctrlKey || event.metaKey || isBusy || !client || elements.supportDialog.open) return;
  if (target instanceof HTMLElement && target.closest('input[type="range"], select') &&
      event.key.startsWith("Arrow")) return;
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    (event.key === "ArrowRight" ? elements.nextButton : elements.previousButton).click();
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
    const result = await nextClient.open(data.slice(0));
    client?.destroy();
    client = nextClient;
    history.reset(data);
    listDirty = true;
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

let renderVersion = 0;
let listDirty = true;
let listedPage = -1;
async function renderCurrentPage() {
  const version = ++renderVersion;
  if (!client) return;
  try {
    const result = await client.render(
      pageIndex,
      Math.max(elements.viewer.clientWidth - 36, 1),
      Math.max(elements.viewer.clientHeight - 36, 1),
      manualZoom,
    );
    if (version !== renderVersion) return;
    pageCount = result.pageCount;
    renderedPageX = result.pageX;
    renderedPageY = result.pageY;
    renderedPageWidth = result.pageWidth;
    renderedPageHeight = result.pageHeight;
    renderImage(result.image, result.pageWidth * result.zoom, result.pageHeight * result.zoom);
    if (listDirty || listedPage !== pageIndex) {
      renderObjectList(result.objects);
      listedPage = pageIndex;
      listDirty = false;
    } else if (selectedObject) {
      highlightObject(selectedObject);
    }
    elements.zoomValue.textContent = `${Math.round(result.zoom * 100)}%`;
    if (manualZoom === null) {
      elements.zoomSlider.value = String(
        Math.min(500, Math.max(10, Math.round(result.zoom * 100))),
      );
    }
    updateNavigation();
  } catch (error) {
    if (version !== renderVersion) return;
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

  highlightObject(object);
}

function highlightObject(object: PdfObjectInfo) {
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
    const result = await history.remove(client, { object: target, page: sourcePage + 1, scope, textMode });
    if (result.count > 0) {
      listDirty = true;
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
    await history.undoOn(rebuilt, entry);
    client.destroy();
    client = rebuilt;
    rebuilt = undefined;
    listDirty = true;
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
  elements.previousButton.disabled = isBusy || !client || pageIndex === 0;
  elements.nextButton.disabled = isBusy || !client || pageIndex >= pageCount - 1;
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
  updateNavigation();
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
