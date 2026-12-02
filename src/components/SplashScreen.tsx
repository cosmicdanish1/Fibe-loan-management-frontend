import React, { useEffect, useRef } from 'react';
import { createTimeline, spring, stagger } from 'animejs';
import fibeLogo from '../assets/fibe-logo.png';

interface Props {
  onDone: () => void;
}

// Drop the society's logo at src/assets/society-logo.(png|jpg|jpeg|svg|webp).
// If no file is there yet, the intro simply starts with the Fibe logo.
const societyLogos = import.meta.glob('../assets/society-logo.{png,jpg,jpeg,svg,webp}', {
  eager: true, query: '?url', import: 'default',
}) as Record<string, string>;
const societyLogo: string | undefined = Object.values(societyLogos)[0];

// Timings (ms). The dashboard mounts behind the shutter from the first frame and loads while the logos play.
const LOGO_IN = 600;
const LOGO_HOLD = 1900;  // long enough to read the text
const LOGO_OUT = 450;
const DIP_MS = 320;      // press down a little before lifting
const DIP_PX = 46;
const LIFT_BOUNCE = 0.42;
const LIFT_MS = 1500;    // slower, bouncier lift

const SplashScreen: React.FC<Props> = ({ onDone }) => {
  const shutterRef = useRef<HTMLDivElement>(null);
  const societyRef = useRef<HTMLDivElement>(null);
  const fibeRef = useRef<HTMLDivElement>(null);
  const sheenRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const shutter = shutterRef.current;
    const society = societyRef.current;
    const fibe = fibeRef.current;
    const sheen = sheenRef.current;
    if (!shutter || !fibe || !sheen) return;

    const finish = () => {
      sessionStorage.setItem('fibe_splash_shown', '1');
      onDone();
    };

    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }

    const tl = createTimeline({ onComplete: finish });
    let t = 150;

    // 1. society logo fades in, holds, fades out
    // (logo + text lines: the group fades, the text lines rise in one after another)
    const textIn = (group: HTMLElement, at: number) => {
      tl.add(group.querySelectorAll('.sp-text'), {
        opacity: [0, 1], translateY: [14, 0], duration: 800, ease: 'outCubic', delay: stagger(180),
      }, at + 250);
    };

    if (societyLogo && society) {
      tl.add(society, { opacity: [0, 1], scale: [0.95, 1], duration: LOGO_IN, ease: 'outCubic' }, t);
      textIn(society, t);
      t += LOGO_IN + LOGO_HOLD;
      tl.add(society, { opacity: [1, 0], scale: [1, 1.02], duration: LOGO_OUT, ease: 'inOutQuad' }, t);
      t += LOGO_OUT;
    }

    // 2. Fibe logo + text fade in, a soft sheen glides across, holds
    tl.add(fibe, { opacity: [0, 1], scale: [0.95, 1], duration: LOGO_IN, ease: 'outCubic' }, t);
    textIn(fibe, t);
    tl.add(sheen, { translateX: ['-120%', '120%'], duration: 1100, ease: 'inOutQuad' }, t + 250);
    t += LOGO_IN + LOGO_HOLD;

    // 3. shutter presses down, then springs up bottom-to-top carrying the logos with it
    tl.add(shutter, { translateY: [0, DIP_PX], duration: DIP_MS, ease: 'outQuad' }, t);
    tl.add(shutter, {
      translateY: [DIP_PX, -(window.innerHeight + 260)],
      ease: spring({ bounce: LIFT_BOUNCE, duration: LIFT_MS }),
    }, t + DIP_MS);

    return () => { tl.revert(); };
  }, [onDone]);

  const logoBox: React.CSSProperties = {
    position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
    opacity: 0, userSelect: 'none', pointerEvents: 'none',
    display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center',
    width: 'max-content', maxWidth: '90vw',
  };

  // Apple-style type: SF Pro on Apple devices, Inter elsewhere; light weight, tight tracking.
  const appleFont = '"SF Pro Display", "SF Pro Text", -apple-system, BlinkMacSystemFont, "Inter", "Helvetica Neue", Arial, sans-serif';
  const headline: React.CSSProperties = {
    fontFamily: appleFont, fontWeight: 600, letterSpacing: '-0.022em', lineHeight: 1.14,
    color: '#1d1d1f', opacity: 0, WebkitFontSmoothing: 'antialiased',
  };
  const caption: React.CSSProperties = {
    fontFamily: appleFont, fontWeight: 400, fontSize: 15, letterSpacing: '-0.005em', lineHeight: 1.45,
    color: '#6e6e73', opacity: 0, WebkitFontSmoothing: 'antialiased',
  };

  return (
    <div
      ref={shutterRef}
      style={{
        position: 'fixed', inset: 0, zIndex: 99999, overflow: 'hidden',
        background: 'linear-gradient(180deg, #ffffff 0%, #f6f8fc 100%)',
        borderBottomLeftRadius: 32, borderBottomRightRadius: 32,
        boxShadow: '0 22px 60px rgba(15,23,42,0.20), 0 1px 0 rgba(15,23,42,0.06)',
        willChange: 'transform',
        pointerEvents: 'all',
      }}
    >
      {/* Glossy lip along the shutter's bottom edge */}
      <div style={{
        position: 'absolute', left: 0, right: 0, bottom: 0, height: 6,
        background: 'linear-gradient(90deg, #3b82f6, #6366f1 50%, #22c55e)', opacity: 0.85,
      }} />

      {societyLogo && (
        <div ref={societyRef} style={logoBox}>
          <img src={societyLogo} alt="" draggable={false}
            style={{ display: 'block', maxWidth: 210, maxHeight: 190, width: 'auto', height: 'auto', mixBlendMode: 'multiply', marginBottom: 34 }} />
          <div className="sp-text" style={{ ...headline, fontSize: 30 }}>
            Espat Karamchari Cooperative<br />Credit Society Limited
          </div>
          <div className="sp-text" style={{ ...caption, marginTop: 16 }}>
            Sarkari Sadan Avenue A, Sector 6<br />Bhilai Nagar, Chhattisgarh (CG)
          </div>
        </div>
      )}

      <div ref={fibeRef} style={logoBox}>
        <img src={fibeLogo} alt="" draggable={false}
          style={{ display: 'block', width: 230, height: 'auto', mixBlendMode: 'multiply', marginBottom: 22 }} />
        <div className="sp-text" style={{ ...headline, fontSize: 26 }}>
          Powered by Fibe Loan Management System
        </div>
        <div className="sp-text" style={{ ...caption, marginTop: 14 }}>
          Kova Studio
        </div>
      </div>

      {/* Light sheen that sweeps across the shutter */}
      <div ref={sheenRef} style={{
        position: 'absolute', top: 0, bottom: 0, left: '-30%', width: '60%',
        background: 'linear-gradient(100deg, transparent 30%, rgba(255,255,255,0.9) 50%, transparent 70%)',
        transform: 'translateX(-120%) skewX(-12deg)', pointerEvents: 'none', mixBlendMode: 'overlay',
      }} />
    </div>
  );
};

export default SplashScreen;
