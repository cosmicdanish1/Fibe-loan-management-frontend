// Shared in-app print preview (ES-1297).
// Electron ships without Chromium's print preview, so the Windows print dialog
// can only say "This app doesn't support print preview". Every print call in the
// renderer is turned into an HTML snapshot (see src/utils/printPreviewShim.ts)
// and shown here as a PDF, with printer / copies / pages choices.
import { app, BrowserWindow, ipcMain } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { pathToFileURL } from 'url';

interface PreviewJob {
  dir: string;
  source: BrowserWindow;
  pageSize: { width: number; height: number };
  landscape: boolean;
  pageCount: number;
}

interface PrintChoice {
  deviceName?: string;
  copies?: number;
  from?: number;
  to?: number;
  useSystemDialog?: boolean;
}

const jobs = new Map<number, PreviewJob>(); // keyed by the preview window's webContents id

const escapeHtml = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

/** Paper size (microns) and orientation of the first page, so the print job matches the preview. */
function readPageSetup(pdf: Buffer) {
  const text = pdf.toString('latin1');
  const box = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/.exec(text);
  const [w, h] = box ? [Number(box[1]), Number(box[2])] : [595, 842]; // A4 in points
  const microns = (points: number) => Math.round((points * 25400) / 72);
  return {
    pageSize: { width: microns(Math.min(w, h)), height: microns(Math.max(w, h)) },
    landscape: w > h,
    pageCount: (text.match(/\/Type\s*\/Page(?![a-zA-Z])/g) || []).length,
  };
}

const shellHtml = (title: string, pageCount: number) => `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Print preview - ${escapeHtml(title)}</title>
<style>
  html,body{margin:0;height:100%;font:13px 'Segoe UI',sans-serif;background:#f4f4f6;color:#1f2430}
  body{display:flex;flex-direction:column}
  header{display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:10px 14px;background:#fff;border-bottom:1px solid #dcdde3}
  label{display:flex;gap:6px;align-items:center}
  select,input,button{font:inherit;padding:5px 8px;border:1px solid #c4c6cf;border-radius:6px;background:#fff}
  #printer{width:210px}
  input[type=number]{width:46px}
  button{cursor:pointer;padding:6px 16px}
  button.primary{background:#7c4dff;border-color:#7c4dff;color:#fff;font-weight:600}
  button:disabled{opacity:.55;cursor:default}
  #status{color:#b3261e}
  .grow{flex:1}
  #pages{position:relative;flex:1;min-height:0;overflow-y:auto;background:#5b5e66;padding:16px 0}
  .sheet{width:min(94%,900px);margin:0 auto 16px;background:#fff;box-shadow:0 1px 6px rgba(0,0,0,.4)}
  .sheet canvas{display:block;width:100%;height:100%}
</style></head><body>
<header>
  <label>Printer <select id="printer"><option value="">Windows default printer</option></select></label>
  <label>Copies <input id="copies" type="number" min="1" max="99" value="1"></label>
  <label>Pages <input id="from" type="number" min="1" max="${pageCount}" placeholder="1">
    to <input id="to" type="number" min="1" max="${pageCount}" placeholder="${pageCount}"> of ${pageCount}</label>
  <span id="status"></span><span class="grow"></span>
  <button id="system" title="Choose paper tray, quality and other driver settings">More options</button>
  <button id="cancel">Close</button>
  <button id="print" class="primary">Print</button>
</header>
<main id="pages"></main>
<script>
  const api = window.printPreviewApi;
  const el = (id) => document.getElementById(id);
  api.printers().then((list) => list.forEach((p) => el('printer').add(new Option(p.displayName || p.name, p.name))));
  async function send(useSystemDialog) {
    el('status').textContent = '';
    el('print').disabled = el('system').disabled = true;
    const result = await api.print({
      deviceName: el('printer').value || undefined,
      copies: Number(el('copies').value) || 1,
      from: Number(el('from').value) || undefined,
      to: Number(el('to').value) || undefined,
      useSystemDialog,
    });
    if (result.success) return window.close();
    el('print').disabled = el('system').disabled = false;
    if (!/cancel/i.test(result.error || '')) el('status').textContent = 'Print failed: ' + result.error;
  }
  el('print').onclick = () => send(false);
  el('system').onclick = () => send(true);
  el('cancel').onclick = () => window.close();
  addEventListener('keydown', (e) => { if (e.key === 'Escape') window.close(); });
</script>
<script src="${pathToFileURL(path.join(__dirname, 'printPreviewViewer.js')).href}"></script>
</body></html>`;

export async function openPrintPreview(html: string, title: string, parent?: BrowserWindow | null): Promise<BrowserWindow> {
  const dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'fibe-print-'));
  const source = new BrowserWindow({
    show: false,
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
  });
  let preview: BrowserWindow | null = null;
  const cleanUp = () => {
    if (!source.isDestroyed()) source.destroy();
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch (error) {
      console.warn('Could not remove print preview files:', error);
    }
  };

  try {
    const sourceFile = path.join(dir, 'source.html');
    fs.writeFileSync(sourceFile, html, 'utf8');
    await source.loadFile(sourceFile);
    await source.webContents.executeJavaScript('document.fonts.ready.then(() => true)');

    const pdf = await source.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, pageSize: 'A4' });
    fs.writeFileSync(path.join(dir, 'preview.pdf'), pdf);
    const setup = readPageSetup(pdf);
    fs.writeFileSync(path.join(dir, 'preview.html'), shellHtml(title, setup.pageCount), 'utf8');

    preview = new BrowserWindow({
      width: 1080,
      height: 800,
      show: false,
      title: `Print preview - ${title}`,
      autoHideMenuBar: true,
      ...(parent && !parent.isDestroyed() ? { parent } : {}),
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        preload: path.join(__dirname, 'printPreviewPreload.js'),
      },
    });
    const id = preview.webContents.id;
    jobs.set(id, { dir, source, ...setup });
    preview.on('closed', () => {
      jobs.delete(id);
      cleanUp();
    });
    await preview.loadFile(path.join(dir, 'preview.html'));
    preview.show();
    return preview;
  } catch (error) {
    if (preview && !preview.isDestroyed()) preview.destroy();
    cleanUp();
    throw error;
  }
}

export function initPrintPreview(): void {
  ipcMain.handle('print-preview-open', async (event, payload: { html: string; title?: string }) => {
    try {
      await openPrintPreview(payload.html, payload.title || 'Report', BrowserWindow.fromWebContents(event.sender));
      return { success: true };
    } catch (error) {
      console.error('Print preview failed:', error);
      return { success: false, error: error instanceof Error ? error.message : String(error) };
    }
  });

  ipcMain.handle('print-preview-pdf', (event) => {
    const job = jobs.get(event.sender.id);
    if (!job) throw new Error('Preview is no longer open');
    return fs.promises.readFile(path.join(job.dir, 'preview.pdf'));
  });

  ipcMain.handle('print-preview-printers', async (event) => {
    if (!jobs.has(event.sender.id)) return [];
    const printers = await event.sender.getPrintersAsync();
    return printers.map((p) => ({ name: p.name, displayName: p.displayName }));
  });

  ipcMain.handle('print-preview-print', (event, choice: PrintChoice) => {
    const job = jobs.get(event.sender.id);
    if (!job) return { success: false, error: 'Preview is no longer open' };

    const options: Electron.WebContentsPrintOptions = {
      silent: !choice.useSystemDialog,
      printBackground: true,
      copies: Math.max(1, Math.floor(choice.copies || 1)),
      landscape: job.landscape,
      pageSize: job.pageSize,
    };
    if (choice.deviceName) options.deviceName = choice.deviceName;
    if (choice.from || choice.to) {
      const from = Math.min(Math.max(choice.from || 1, 1), job.pageCount);
      const to = Math.min(Math.max(choice.to || job.pageCount, from), job.pageCount);
      options.pageRanges = [{ from: from - 1, to: to - 1 }]; // Electron counts pages from 0
    }
    return new Promise<{ success: boolean; error?: string }>((resolve) => {
      job.source.webContents.print(options, (success, failureReason) => {
        resolve(success ? { success: true } : { success: false, error: failureReason });
      });
    });
  });
}
