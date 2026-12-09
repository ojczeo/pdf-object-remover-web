# PDF Object Remover — Browser App

This is a static, browser-only version of PDF Object Remover. It reads a selected PDF into memory, processes it with MuPDF.js/WebAssembly in a Web Worker, and downloads the edited bytes. The app does not upload documents or call a PDF-processing API.

![App](https://ojczeo.github.io/pdf-object-remover-web/)

![image](screenshot.png)

![image](pdf-editor.gif)

This application was inspired by [Profhameed’s PDF Object Remover](https://github.com/Profhameed/pdf-object-remover) and rewritten in TypeScript to run entirely in the browser.

# Support
Like it? Consider buying me a coffee 🙏
[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-FFDD00?logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/codelaborer)

## Install and use offline

Open the production app once over HTTPS (or localhost) and wait for **Ready for offline use**. The app caches the editor and PDF engine, not your documents. In Chrome, choose **Install app** in the footer when available, or use the install option in the browser menu. You can then reopen the app and edit and download local PDFs without a connection, even without installing it. Clearing site data removes the offline copy.

To try this locally, run `npm run build` and `npm run preview`; the development server does not install a service worker.

## Run and build

```bash
npm install
npm run dev
npm test
npm run build
```

Deploy the contents of `dist/` to a static web host. The generated `index.html`, JavaScript, and MuPDF WebAssembly file are all served as static assets; no server-side PDF processing is needed.

## Deploy to GitHub Pages

The repository includes [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml). It builds and deploys the app automatically after every push to the `main` branch.

To enable it in GitHub:

1. Push this repository, including the workflow file, to GitHub.
2. Open **Settings → Pages**.
3. Under **Build and deployment**, select **GitHub Actions** as the source.
4. Push to `main` or start the **Deploy to GitHub Pages** workflow manually from the **Actions** tab.

The workflow publishes `dist/` as a static Pages artifact. TypeScript is only used during the Vite build; no TypeScript files are served to visitors and no server is required at runtime.

## Supported workflows

Use **Undo** or **Ctrl+Z / ⌘Z** to reverse the last removal, including matches removed from multiple pages. Open **History** (**Ctrl+H / ⌘H**, if not intercepted by the browser or OS) to inspect removals, newest first. Expand an entry for its details, or choose its **Undo** button to reverse that removal while reapplying later removals. History has no fixed entry limit and is kept in memory for the current PDF; opening another file or reloading clears the history.

Select **Keyboard shortcuts** in the footer for a quick reference. Use **Ctrl+O / ⌘O** to open a PDF, **Ctrl+S / ⌘S** to download it, **← / →** to change pages, **↑ / ↓** to cycle through objects, and **Delete** or **Backspace** to remove the selected object after confirmation. Hold Cmd or Ctrl and scroll over the preview, or use that modifier with + or - to zoom and with 0 to fit the page. Trackpad pinch also zooms.

- Open a local PDF with the file chooser or drag and drop, browse pages, enter a page number, and use the page slider.
- Fit pages to the viewer or zoom from 10% to 500%; scroll or drag to pan when manually zoomed.
- Inspect page text, embedded images, and vector graphics, and select an item to highlight its bounds.
- Remove the selected text by location (default) or by content, on the current page or matching pages throughout the document.
- Remove an image or vector region on the current page or at the same coordinates on all pages.
- Download a cleaned `*.edited.pdf` copy. The browser cannot overwrite the user's original path.
- The object inspector scrolls independently so long lists do not resize the workspace.
- The footer links to the author, source repository, and optional support page; a support prompt appears before downloading. Choose **Maybe later** or **Buy me a coffee** to download, or press **Esc** to cancel. Select **Don’t show it anymore** to skip the prompt on future downloads; this preference is saved locally.

## Important limitations

- Image and vector deletion use permanent bounding-box redactions, not direct deletion of a selected PDF xref/object. Other intersecting images or vector content can be removed too; inspect the result before relying on it.
- The all-pages image/vector option applies the selected bounds to each page; it does not identify a shared image resource across pages as the desktop app does.
- Text that is represented as vector outlines, or documents with unusual structure/encoding, may not be detected as ordinary text.
- Behavior is not identical to PyMuPDF. Complex clipping, transparency, rotated/cropped pages, and malformed or protected PDFs may produce different results or fail to open.
- Saving downloads a new file and does not create the desktop app's `*.original.pdf` backup.
- MuPDF.js is distributed under AGPL-3.0-or-later or a commercial license. See [LICENSE](LICENSE) and the [upstream project](https://github.com/ArtifexSoftware/mupdf.js).
