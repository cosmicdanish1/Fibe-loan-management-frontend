import React, { useEffect, useRef } from 'react';
import { createTimeline, spring } from 'animejs';

interface Props {
  onDone: () => void;
}

// The dashboard mounts behind this shutter right away and loads while it waits.
const HOLD_MS = 450;   // shutter stays closed while the app starts loading behind it
const DIP_MS = 220;    // small downward anticipation before lifting
const DIP_PX = 22;

const SplashScreen: React.FC<Props> = ({ onDone }) => {
  const shutterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = shutterRef.current;
    if (!el) return;

    // Respect reduced-motion: skip straight to the app.
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      sessionStorage.setItem('fibe_splash_shown', '1');
      onDone();
      return;
    }

    const tl = createTimeline({
      onComplete: () => {
        sessionStorage.setItem('fibe_splash_shown', '1');
        onDone();
      },
    })
      // anticipation: the shutter presses down a touch...
      .add(el, { translateY: [0, DIP_PX], duration: DIP_MS, ease: 'outQuad' }, HOLD_MS)
      // ...then springs up from bottom to top, revealing the dashboard
      .add(el, {
        translateY: [DIP_PX, -(window.innerHeight + 80)],
        ease: spring({ bounce: 0.28, duration: 950 }),
      }, HOLD_MS + DIP_MS);

    return () => { tl.revert(); };
  }, [onDone]);

  return (
    <div
      ref={shutterRef}
      style={{
        position: 'fixed', inset: 0, zIndex: 99999,
        background: 'linear-gradient(180deg, #ffffff 0%, #f4f6fa 100%)',
        borderBottomLeftRadius: 28, borderBottomRightRadius: 28,
        boxShadow: '0 18px 50px rgba(15,23,42,0.22), 0 2px 0 rgba(15,23,42,0.06)',
        willChange: 'transform',
        pointerEvents: 'all',
      }}
    />
  );
};

export default SplashScreen;
