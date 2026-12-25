// Preload for the print preview window only (see printPreview.ts).
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('printPreviewApi', {
  pdf: () => ipcRenderer.invoke('print-preview-pdf'),
  printers: () => ipcRenderer.invoke('print-preview-printers'),
  print: (choice: unknown) => ipcRenderer.invoke('print-preview-print', choice),
});
