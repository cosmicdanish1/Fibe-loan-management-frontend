/**
 * "Ask assistant" on an error message (ES-441).
 *
 * The error dialog (notifyError) shows an "Ask assistant" link. Clicking it does not call the AI itself: it raises this
 * window event, and the floating assistant (FloatingChatBot) opens and asks the question with the screen the employee
 * has open, so the answer is role- and screen-aware like any other question.
 */
export const ASK_ASSISTANT_EVENT = 'fibe:ask-assistant';

export interface AskAssistantDetail { text: string }

/** The question sent to the assistant for an error the employee just saw. Plain text only, no technical reference id. */
export function errorQuestion(headline: string, lines: string[]): string {
  const shown = [headline, ...lines].map((s) => String(s || '').trim()).filter(Boolean).join(' ');
  return `Why did this fail and what should I do? The screen said: "${shown.slice(0, 400)}"`;
}

/** Ask the floating assistant about an error message. Does nothing when the assistant is switched off (nobody listens). */
export function askAssistantAboutError(headline: string, lines: string[]): void {
  try {
    window.dispatchEvent(new CustomEvent<AskAssistantDetail>(ASK_ASSISTANT_EVENT, { detail: { text: errorQuestion(headline, lines) } }));
  } catch { /* no window (tests / SSR): nothing to open */ }
}
