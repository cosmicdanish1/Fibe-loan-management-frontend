import React, { useEffect } from 'react';

/**
 * Tells the desktop shell that the screen itself has loaded and drawn, so the (hidden) window can be shown.
 * Render it next to the lazily loaded screen, inside the same Suspense boundary: React then runs this effect only
 * after the screen's code has arrived, so the user never sees "Verifying session…" or a loader flash by first.
 */
const WindowReadySignal: React.FC = () => {
  useEffect(() => {
    // no requestAnimationFrame: a hidden window does not run animation frames
    (window as any).electronAPI?.signalContentReady?.();
  }, []);
  return null;
};

export default WindowReadySignal;
