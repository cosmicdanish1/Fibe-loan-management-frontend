import React from 'react';
import { useLoadingAnimation, type LoadingAnimationId } from '../../config/loadingAnimation';
import { useTranslation } from 'react-i18next';

interface Props {
  /** Force one animation (Settings previews). Omit to use the user's choice. */
  variant?: LoadingAnimationId;
  /** Height of the area the animation fills. */
  height?: number | string;
  /** Optional caption under the animation. */
  label?: string;
}

const BLUE = '#3b82f6';

// Pure CSS, compositor-only (transform/opacity) so the motion stays smooth even while the main thread is busy.
const CSS = `
@keyframes lx-ring-rot  { to { transform: rotate(360deg); } }
@keyframes lx-ring-dash {
  0%   { stroke-dasharray: 1 200;  stroke-dashoffset: 0; }
  50%  { stroke-dasharray: 90 200; stroke-dashoffset: -35px; }
  100% { stroke-dasharray: 90 200; stroke-dashoffset: -124px; }
}
@keyframes lx-dot {
  0%, 80%, 100% { transform: scale(.55); opacity: .35; }
  40%           { transform: scale(1);   opacity: 1; }
}
@keyframes lx-bar-a { 0% { transform: translateX(-100%) scaleX(.3); } 60% { transform: translateX(60%) scaleX(.9); } 100% { transform: translateX(210%) scaleX(.3); } }
@keyframes lx-bar-b { 0% { transform: translateX(-100%) scaleX(.2); } 60% { transform: translateX(-100%) scaleX(.2); } 100% { transform: translateX(210%) scaleX(.6); } }
.lx-s { will-change: transform, opacity; backface-visibility: hidden; }
@media (prefers-reduced-motion: reduce) { .lx-s, .lx-s * { animation-duration: 4s !important; } }
`;

const ensureStyles = () => {
  if (typeof document === 'undefined' || document.getElementById('lx-loader-styles')) return;
  const el = document.createElement('style');
  el.id = 'lx-loader-styles';
  el.textContent = CSS;
  document.head.appendChild(el);
};

const Spinner: React.FC = () => {
  ensureStyles();
  return (
    <svg className="lx-s" width="34" height="34" viewBox="0 0 50 50" aria-hidden
      style={{ animation: 'lx-ring-rot 1.6s linear infinite' }}>
      <circle cx="25" cy="25" r="20" fill="none" stroke={`${BLUE}22`} strokeWidth="4" />
      <circle cx="25" cy="25" r="20" fill="none" stroke={BLUE} strokeWidth="4" strokeLinecap="round"
        style={{ animation: 'lx-ring-dash 1.6s cubic-bezier(.4,0,.2,1) infinite' }} />
    </svg>
  );
};

const Dots: React.FC = () => {
  ensureStyles();
  return (
    <div style={{ display: 'flex', gap: 8 }}>
      {[0, 0.16, 0.32].map(d => (
        <span key={d} className="lx-s" style={{
          width: 10, height: 10, borderRadius: '50%', background: BLUE,
          animation: `lx-dot 1.2s cubic-bezier(.45,0,.55,1) ${d}s infinite both`,
        }} />
      ))}
    </div>
  );
};

const Bar: React.FC = () => {
  ensureStyles();
  const seg = (name: string, delay: string): React.CSSProperties => ({
    position: 'absolute', inset: 0, width: '45%', borderRadius: 3, background: BLUE, transformOrigin: 'left center',
    animation: `${name} 1.8s cubic-bezier(.4,0,.2,1) ${delay} infinite both`,
  });
  return (
    <div style={{ position: 'relative', width: 140, height: 4, borderRadius: 3, background: `${BLUE}22`, overflow: 'hidden' }}>
      <span className="lx-s" style={seg('lx-bar-a', '0s')} />
      <span className="lx-s" style={seg('lx-bar-b', '.5s')} />
    </div>
  );
};

const VARIANTS: Record<LoadingAnimationId, React.FC> = { spinner: Spinner, dots: Dots, bar: Bar };

/** Animated loading indicator. Uses the animation chosen in Settings → Dashboard. */
const LoadingAnimation: React.FC<Props> = ({ variant, height = 120, label }) => {
  const { t } = useTranslation();
  const chosen = useLoadingAnimation();
  const Variant = VARIANTS[variant ?? chosen];

  return (
    <div
      role="status"
      aria-label={label ?? t('Loading')}
      style={{ height, width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10 }}
    >
      <Variant key={variant ?? chosen} />
      {label && <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '.04em', color: 'var(--aw-text-muted, #94a3b8)' }}>{label}</span>}
    </div>
  );
};

export default LoadingAnimation;
