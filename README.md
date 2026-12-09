# PDF Object Remover — Browser App

This is a static, browser-only version of PDF Object Remover. It reads a selected PDF into memory, processes it with MuPDF.js/WebAssembly in a Web Worker, and downloads the edited bytes. The app does not upload documents or call a PDF-processing API.

## Run and build

```bash
npm install
npm run dev
npm test
npm run build
```

Deploy the contents of `dist/` to a static web host. The generated `index.html`, JavaScript, and MuPDF WebAssembly file are all served as static assets; no server-side PDF processing is needed.

## Supported workflows

- Open a local PDF with the file chooser or drag and drop, browse pages, enter a page number, and use the page slider.
- Fit pages to the viewer or zoom from 10% to 500%; scroll or drag to pan when manually zoomed.
- Inspect page text, embedded images, and vector graphics, and select an item to highlight its bounds.
- Remove the selected text by location (default) or by content, on the current page or matching pages throughout the document.
- Remove an image or vector region on the current page or at the same coordinates on all pages.
- Download a cleaned `*.edited.pdf` copy. The browser cannot overwrite the user's original path.
- The object inspector scrolls independently so long lists do not resize the workspace.
- The footer links to the author, source repository, and optional support page; a dismissible support prompt appears after each successful download.

## Important limitations

- Image and vector deletion use permanent bounding-box redactions, not direct deletion of a selected PDF xref/object. Other intersecting images or vector content can be removed too; inspect the result before relying on it.
- The all-pages image/vector option applies the selected bounds to each page; it does not identify a shared image resource across pages as the desktop app does.
- Text that is represented as vector outlines, or documents with unusual structure/encoding, may not be detected as ordinary text.
- Behavior is not identical to PyMuPDF. Complex clipping, transparency, rotated/cropped pages, and malformed or protected PDFs may produce different results or fail to open.
- Saving downloads a new file and does not create the desktop app's `*.original.pdf` backup.
- MuPDF.js is distributed under AGPL-3.0-or-later or a commercial license. See [LICENSE](LICENSE) and the [upstream project](https://github.com/ArtifexSoftware/mupdf.js).
