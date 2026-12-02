/**
 * Report text size (Settings → Reports). Scales the on-screen monospace report documents only; printing is not touched.
 * Saved per computer in localStorage, applied as the CSS variable --report-text-scale on <html>, and broadcast so
 * report windows that are already open change at once.
 */
export type ReportTextSizeId = 'small' | 'normal' | 'large' | 'xlarge' | 'xxlarge';

export const REPORT_TEXT_SIZES: Array<{ id: ReportTextSizeId; label: string; scale: number }> = [
  { id: 'small', label: 'Small', scale: 0.9 },
  { id: 'normal', label: 'Normal', scale: 1 },
  { id: 'large', label: 'Large', scale: 1.2 },
  { id: 'xlarge', label: 'Extra large', scale: 1.4 },
  { id: 'xxlarge', label: 'Huge', scale: 1.7 },
];

export const REPORT_TEXT_SIZE_KEY = 'lms-report-text-size';
export const REPORT_TEXT_SIZE_CHANNEL = 'lms_report_text_size';
export const DEFAULT_REPORT_TEXT_SIZE: ReportTextSizeId = 'normal';

export const isReportTextSizeId = (v: unknown): v is ReportTextSizeId =>
  REPORT_TEXT_SIZES.some((s) => s.id === v);

export const reportTextScale = (id: ReportTextSizeId): number =>
  REPORT_TEXT_SIZES.find((s) => s.id === id)?.scale ?? 1;

export const getReportTextSize = (): ReportTextSizeId => {
  try {
    const raw = localStorage.getItem(REPORT_TEXT_SIZE_KEY);
    return isReportTextSizeId(raw) ? raw : DEFAULT_REPORT_TEXT_SIZE;
  } catch {
    return DEFAULT_REPORT_TEXT_SIZE;
  }
};

/** Puts the scale on the document so every .report-doc follows it. */
export const applyReportTextSize = (id: ReportTextSizeId): void => {
  if (typeof document === 'undefined') return;
  document.documentElement.style.setProperty('--report-text-scale', String(reportTextScale(id)));
};

/** Saves the choice, applies it here and tells the other open windows. */
export const setReportTextSize = (id: ReportTextSizeId): void => {
  try { localStorage.setItem(REPORT_TEXT_SIZE_KEY, id); } catch { /* storage unavailable */ }
  applyReportTextSize(id);
  try {
    const bc = new BroadcastChannel(REPORT_TEXT_SIZE_CHANNEL);
    bc.postMessage({ reportTextSize: id });
    bc.close();
  } catch { /* no broadcast support */ }
};

/** Call once per window: applies the saved size and follows changes made in the Settings window. Returns a cleanup. */
export const startReportTextSizeSync = (): (() => void) => {
  applyReportTextSize(getReportTextSize());
  let bc: BroadcastChannel | null = null;
  try {
    bc = new BroadcastChannel(REPORT_TEXT_SIZE_CHANNEL);
    bc.onmessage = (e) => {
      if (isReportTextSizeId(e.data?.reportTextSize)) {
        try { localStorage.setItem(REPORT_TEXT_SIZE_KEY, e.data.reportTextSize); } catch { /* ignore */ }
        applyReportTextSize(e.data.reportTextSize);
      }
    };
  } catch { /* no broadcast support */ }
  return () => { try { bc?.close(); } catch { /* ignore */ } };
};
