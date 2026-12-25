// Draws the pages in the print preview window (ES-1297). Bundled on its own by
// scripts/build-print-viewer.js, because Electron's built-in PDF viewer often
// leaves the pages blank.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as pdfjsWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';

// The page is opened from a temp file, where Chromium does not allow workers:
// with this set, PDF.js runs in the window itself.
(globalThis as any).pdfjsWorker = pdfjsWorker;

const holder = document.getElementById('pages') as HTMLElement;
const status = document.getElementById('status') as HTMLElement;

async function start() {
  const data: Uint8Array = await (window as any).printPreviewApi.pdf();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(data), isEvalSupported: false }).promise;
  const drawn = new Map<number, HTMLCanvasElement>();
  const sheets: HTMLElement[] = [];

  for (let n = 1; n <= pdf.numPages; n++) {
    const { width, height } = (await pdf.getPage(n)).getViewport({ scale: 1 });
    const sheet = document.createElement('div');
    sheet.className = 'sheet';
    sheet.style.aspectRatio = `${width} / ${height}`;
    holder.appendChild(sheet);
    sheets.push(sheet);
  }

  const draw = async (index: number) => {
    const sheet = sheets[index];
    if (!sheet || drawn.has(index)) return;
    const canvas = document.createElement('canvas');
    drawn.set(index, canvas);
    const page = await pdf.getPage(index + 1);
    const scale = (sheet.clientWidth / page.getViewport({ scale: 1 }).width) * Math.max(window.devicePixelRatio, 1.5);
    const viewport = page.getViewport({ scale });
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    // 'print' does not wait for animation frames, which can stall while the window is covered
    await page.render({ canvasContext: canvas.getContext('2d')!, viewport, intent: 'print' }).promise;
    if (drawn.get(index) === canvas) sheet.replaceChildren(canvas);
  };

  // Only the pages near the visible part are kept, so a very long report stays light.
  const update = () => {
    const margin = holder.clientHeight;
    const top = holder.scrollTop - margin;
    const bottom = holder.scrollTop + holder.clientHeight + margin;
    sheets.forEach((sheet, index) => {
      const near = sheet.offsetTop + sheet.offsetHeight > top && sheet.offsetTop < bottom;
      if (near) {
        draw(index).catch(showError);
      } else if (drawn.has(index)) {
        drawn.delete(index);
        sheet.replaceChildren();
      }
    });
  };
  holder.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  update();
}

function showError(error: unknown) {
  console.error('Print preview could not draw the pages:', error);
  status.textContent = `The pages could not be shown: ${error instanceof Error ? error.message : String(error)}`;
}

start().catch(showError);
