/**
 * Runs a theme change inside the browser's View Transitions API so the new
 * theme sweeps outward as a circle from the control that was clicked.
 * Falls back to an instant change where the API is missing or the user
 * prefers reduced motion.
 *
 * While the circle grows, the controls' own colour transitions are held (html.theme-switching in input.css):
 * otherwise the new theme is revealed half-way through hundreds of small fades and looks patchy.
 */
export function runThemeTransition(origin: { x: number; y: number } | undefined, update: () => void): void {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> } };
  const root = document.documentElement;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!doc.startViewTransition || reduced || root.dataset.motion === 'off') {
    update();
    return;
  }

  const x = origin?.x ?? window.innerWidth / 2;
  const y = origin?.y ?? window.innerHeight / 2;
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

  root.classList.add('theme-switching');
  const transition = doc.startViewTransition(update);
  const done = () => root.classList.remove('theme-switching');
  transition.finished.then(done, done);
  transition.ready
    .then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 600, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', pseudoElement: '::view-transition-new(root)' },
      );
    })
    .catch(() => { /* transition skipped; the theme change already applied */ });
}
