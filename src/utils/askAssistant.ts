/**
 * "Ask assistant" on an error message (ES-441).
 *
 * The error dialog (notifyError) shows an "Ask assistant" link. Clicking it does not call the AI itself: it raises this
 * window event, and the Kova AI window opens and asks the question with the screen the employee
 * has open, so the answer is role- and screen-aware like any other question.
 */
import { handOverQuestion, openKovaWindow } from '../service/Utility/KovaAI/lib/kovaApi';

export const ASK_ASSISTANT_EVENT = 'fibe:ask-assistant';

export interface AskAssistantDetail { text: string }

/** The question sent to the assistant for an error the employee just saw. Plain text only, no technical reference id. */
export function errorQuestion(headline: string, lines: string[]): string {
  const shown = [headline, ...lines].map((s) => String(s || '').trim()).filter(Boolean).join(' ');
  return `Why did this fail and what should I do? The screen said: "${shown.slice(0, 400)}"`;
}

/**
 * Ask Kova AI about an error message. The floating bubble is gone (ES-1184): the question is handed to the Kova AI window,
 * which opens (or, if already open, picks it up) and asks it with the screen the employee has open.
 */
export function askAssistantAboutError(headline: string, lines: string[]): void {
  const text = errorQuestion(headline, lines);
  try {
    window.dispatchEvent(new CustomEvent<AskAssistantDetail>(ASK_ASSISTANT_EVENT, { detail: { text } }));
    handOverQuestion(text);
    openKovaWindow();
  } catch { /* no window (tests / SSR): nothing to open */ }
}
