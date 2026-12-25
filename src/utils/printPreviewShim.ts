// Routes every window.print() and iframe print() to the in-app print preview
// (ES-1297). Installed once from main.tsx, so report screens keep calling print()
// as before. Passbook printing has its own main-process path and is not affected.

/** Antd and other CSS-in-JS add rules through the CSSOM, which outerHTML does not include. */
const cssText = (sheet: CSSStyleSheet): string => {
  try {
    return Array.from(sheet.cssRules, (rule) => rule.cssText).join('\n');
  } catch {
    return '';
  }
};

const toDataUrl = (img: HTMLImageElement): string | null => {
  if (!img.complete || !img.naturalWidth) return null;
  const canvas = img.ownerDocument.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  canvas.getContext('2d')?.drawImage(img, 0, 0);
  try {
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
};

/** A static copy of the document as it is on screen right now. */
export const snapshotDocument = (doc: Document): string => {
  const root = doc.documentElement.cloneNode(true) as HTMLElement;
  const pairs = <T extends Element>(selector: string): [T, T][] => {
    const copies = root.querySelectorAll<T>(selector);
    return Array.from(doc.documentElement.querySelectorAll<T>(selector), (el, i) => [el, copies[i]!]);
  };

  pairs<HTMLStyleElement>('style').forEach(([el, copy]) => {
    if (el.sheet) copy.textContent = cssText(el.sheet) || el.textContent;
  });
  pairs<HTMLInputElement>('input').forEach(([el, copy]) => {
    copy.setAttribute('value', el.value);
    copy.toggleAttribute('checked', el.checked);
  });
  pairs<HTMLTextAreaElement>('textarea').forEach(([el, copy]) => { copy.textContent = el.value; });
  pairs<HTMLSelectElement>('select').forEach(([el, copy]) => {
    Array.from(copy.options).forEach((option, i) => option.toggleAttribute('selected', !!el.options[i]?.selected));
  });
  // blob: images only exist inside this window, so carry the pixels across
  pairs<HTMLImageElement>('img').forEach(([el, copy]) => {
    if (el.src.startsWith('blob:')) {
      const data = toDataUrl(el);
      if (data) copy.setAttribute('src', data);
    }
  });
  pairs<HTMLCanvasElement>('canvas').forEach(([el, copy]) => {
    try {
      const img = doc.createElement('img');
      img.src = el.toDataURL('image/png');
      img.className = el.className;
      img.style.cssText = el.style.cssText;
      copy.replaceWith(img);
    } catch {
      /* a tainted canvas stays blank */
    }
  });
  root.querySelectorAll('script, iframe').forEach((el) => el.remove());

  const head = root.querySelector('head') ?? root.insertBefore(doc.createElement('head'), root.firstChild);
  const base = doc.createElement('base');
  base.href = document.baseURI;
  head.prepend(base);
  const meta = doc.createElement('meta');
  meta.setAttribute('charset', 'utf-8');
  head.prepend(meta);
  const adopted = (doc.adoptedStyleSheets ?? []).map(cssText).join('\n');
  if (adopted) {
    const style = doc.createElement('style');
    style.textContent = adopted;
    head.appendChild(style);
  }
  return `<!DOCTYPE html>\n${root.outerHTML}`;
};

export const installPrintPreview = (): void => {
  const api = (window as any).electronAPI;
  if (!api?.openPrintPreview) return; // plain browser: keep the browser's own preview

  // The snapshot is taken synchronously: callers remove their iframe or change view right after print().
  const preview = (win: Window) => {
    const html = snapshotDocument(win.document);
    const title = win.document.title || document.title;
    api.openPrintPreview({ html, title })
      .then((result: { success: boolean; error?: string }) => {
        if (!result?.success) window.alert(`Could not open the print preview: ${result?.error ?? 'unknown error'}`);
      })
      .catch((error: unknown) => console.error('Print preview failed:', error));
    setTimeout(() => win.dispatchEvent(new Event('afterprint')), 0);
  };

  window.print = () => preview(window);

  const descriptor = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!;
  const patched = new WeakSet<() => void>();
  Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
    ...descriptor,
    get(this: HTMLIFrameElement) {
      const win = descriptor.get!.call(this) as Window | null;
      try {
        if (win && !patched.has(win.print)) {
          const print = () => preview(win);
          patched.add(print);
          win.print = print;
        }
      } catch {
        /* cross-origin frame: leave it alone */
      }
      return win;
    },
  });
};
