import React, { useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { createTimeline, stagger, type Timeline } from 'animejs';
import type { RootState } from '../store';
import { currentResolved } from '../config/motion';
import './splash.css';

interface Props {
  onDone: () => void;
}

// ── What the intro says ─────────────────────────────────────────────────────
// Another society only needs its own logo file and these lines.
// `gearLogo`: the logo is a gear around a disc, so the gear turns while the disc stays upright.
// Set it to false for any other shape and the logo arrives as one piece.
const SOCIETY = {
  name: ['Espat Karamchari Cooperative', 'Credit Society Limited'],
  address: ['Sarkari Sadan Avenue A, Sector 6', 'Bhilai Nagar, Chhattisgarh (CG)'],
  gearLogo: true,
};
const PRODUCT = { name: 'Powered by Fibe Loan Management System', maker: 'Kova Studio' };

// Drop the society's logo at src/assets/society-logo.(png|jpg|jpeg|svg|webp).
// If no file is there, the intro starts with the Fibe logo.
const societyLogos = import.meta.glob('../assets/society-logo.{png,jpg,jpeg,svg,webp}', {
  eager: true, query: '?url', import: 'default',
}) as Record<string, string>;
const societyLogo: string | undefined = Object.values(societyLogos)[0];

// Timings (ms). The dashboard mounts behind the shutter from the first frame and loads while this plays.
const SOCIETY_MS = 2700; // arrive and hold, long enough to read the name
const HANDOVER_MS = 320; // gear starts opening before the Fibe mark is drawn inside it
const FIBE_MS = 2300;
const LOGO_WAIT_MS = 800; // never hold the intro longer than this for the logo file

// Outline of a 12-tooth gear (same tooth count as the society logo) in a 100×100 box
const COG_PATH = (() => {
  const pt = (r: number, deg: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(50 + r * Math.cos(a)).toFixed(2)} ${(50 + r * Math.sin(a)).toFixed(2)}`;
  };
  const points: string[] = [];
  for (let i = 0; i < 12; i++) {
    const a = i * 30;
    points.push(pt(41, a - 8.5), pt(49, a - 6), pt(49, a + 6), pt(41, a + 8.5));
  }
  return `M${points.join('L')}Z`;
})();

const Cog: React.FC<{ className: string }> = ({ className }) => (
  <svg className={`sp-cog ${className}`} viewBox="0 0 100 100" aria-hidden="true">
    <path d={COG_PATH} />
    <circle cx="50" cy="50" r="33" />
    <circle cx="50" cy="50" r="12" />
  </svg>
);

// The Fibe logo as shapes (traced from assets/fibe-logo.png) so it can be drawn on, stays sharp on any
// screen and works on a dark background, which the white-backed PNG cannot.
const FibeMark: React.FC = () => (
  <svg className="sp-fibe" viewBox="340 222 582 720" aria-hidden="true">
    <defs>
      <linearGradient id="sp-g-ribbon" gradientUnits="userSpaceOnUse" x1="520" y1="330" x2="650" y2="700">
        <stop offset="0" stopColor="#80c63c" /><stop offset="0.5" stopColor="#3fa045" /><stop offset="1" stopColor="#0b8442" />
      </linearGradient>
      <linearGradient id="sp-g-wing1" gradientUnits="userSpaceOnUse" x1="560" y1="480" x2="870" y2="240">
        <stop offset="0" stopColor="#00398f" /><stop offset="0.5" stopColor="#0065cc" /><stop offset="1" stopColor="#0099ff" />
      </linearGradient>
      <linearGradient id="sp-g-wing2" gradientUnits="userSpaceOnUse" x1="600" y1="530" x2="805" y2="425">
        <stop offset="0" stopColor="#003488" /><stop offset="1" stopColor="#0079e0" />
      </linearGradient>
      <mask id="sp-m-ribbon" maskUnits="userSpaceOnUse" x="340" y="222" width="582" height="720">
        <path className="sp-draw" pathLength={1} strokeWidth={170} d="M660 735C660 640 590 600 520 545C440 480 440 390 565 310" />
      </mask>
      <mask id="sp-m-wing1" maskUnits="userSpaceOnUse" x="340" y="222" width="582" height="720">
        <path className="sp-draw" pathLength={1} strokeWidth={210} d="M560 525C560 400 600 340 700 318L900 272" />
      </mask>
      <mask id="sp-m-wing2" maskUnits="userSpaceOnUse" x="340" y="222" width="582" height="720">
        <path className="sp-draw" pathLength={1} strokeWidth={190} d="M612 575C612 500 650 487 700 478L830 450" />
      </mask>
    </defs>
    <path mask="url(#sp-m-ribbon)" fill="url(#sp-g-ribbon)"
      d="M548 328C480 350 436 400 436 457C436 500 462 535 492 562L602 650C625 670 641 690 641 716C668 708 687 685 687 655C687 625 670 607 650 592L548 519C515 495 493 468 493 428C493 390 515 355 548 328Z" />
    <path mask="url(#sp-m-wing1)" fill="url(#sp-g-wing1)"
      d="M878 229L645 281C590 293 544 350 544 415C544 450 555 478 572 502C580 430 615 383 675 371L797 346C845 335 874 285 878 229Z" />
    <path mask="url(#sp-m-wing2)" fill="url(#sp-g-wing2)"
      d="M809 417L650 449C615 455 592 480 584 511L652 560C655 540 668 527 690 523L735 516C775 508 804 465 809 417Z" />
    <g className="sp-word">
      <path className="sp-letter" d="M352 935V770Q352 751 371 751H501L499 774Q498 780 492 780H385V830H488L486 859H385V935Z" />
      <path className="sp-letter" d="M533 803H566V935H533Z" />
      <path className="sp-letter" fillRule="evenodd"
        d="M605 743H638V816C650 804 666 798 684 798C722 798 751 828 751 867.500C751 907 722 937 684 937C665 937 649 931 638 919V935H605ZM678 827A41 41 0 1 0 678 909A41 41 0 1 0 678 827Z" />
      <path className="sp-letter" fillRule="evenodd"
        d="M909 879H807C811 898 826 909 846 909C862 909 874 905 884 897L902 915C888 930 868 937 845 937C803 937 775 907 775 868C775 828 804 798 843 798C882 798 910 828 910 867C910 872 910 876 909 879ZM807 857H880C877 838 862 824 844 824C825 824 811 838 807 857Z" />
    </g>
    <path className="sp-dot" d="M533 762H566V789H533Z" />
  </svg>
);

const Lines: React.FC<{ text: string[] }> = ({ text }) => (
  <>{text.map(line => <span className="sp-line" key={line}><span>{line}</span></span>)}</>
);

const SplashScreen: React.FC<Props> = ({ onDone }) => {
  const dark = useSelector((s: RootState) => s.theme.interfaceMode === 'dark');
  const shutterRef = useRef<HTMLDivElement>(null);
  // Kept in a ref so a re-render of the parent can never restart the intro
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const shutter = shutterRef.current;
    if (!shutter) return;

    const finish = () => {
      sessionStorage.setItem('fibe_splash_shown', '1');
      onDoneRef.current();
    };

    // Settings > Animations, calm mode and the system "reduce motion" switch all apply here.
    // Those are choices, so the intro is skipped. A slow PC is not a choice: it still gets the intro, as plain fades.
    const motion = currentResolved();
    const lite = motion.reason === 'slow-pc';
    if (motion.mode === 'off' && !lite) {
      finish();
      return;
    }

    let cancelled = false;
    let leaving = false;
    let intro: Timeline | null = null;
    let exit: Timeline | null = null;
    const $ = (selector: string) => shutter.querySelectorAll<HTMLElement>(selector);

    // The shutter presses down a little, then lifts away and uncovers the dashboard.
    const leave = () => {
      if (leaving || cancelled) return;
      leaving = true;
      intro?.pause();
      shutter.style.pointerEvents = 'none'; // the dashboard is usable while the shutter is still lifting
      exit = createTimeline({ onComplete: finish });
      if (lite) {
        exit.add(shutter, { opacity: [1, 0], duration: 300, ease: 'outQuad' });
        return;
      }
      exit
        .add(shutter, { translateY: ['0px', '22px'], duration: 240, ease: 'outQuad' })
        .add(shutter, { translateY: ['22px', `${-(window.innerHeight + 80)}px`], duration: 820, ease: 'inOutQuart' });
    };

    // Slower PCs: the same story told with plain fades only.
    const playLite = (tl: Timeline) => {
      const fade = (sel: string, at: number, to = 1) =>
        tl.add($(sel), { opacity: to, duration: 350, ease: 'outQuad' }, at);
      tl.set($('.sp-draw'), { strokeDashoffset: 0 }, 0);
      let t = 0;
      if (societyLogo) {
        fade('.sp-society .sp-ring, .sp-society .sp-disc, .sp-society .sp-line > span, .sp-society .sp-sub', 0);
        t = SOCIETY_MS - 500;
        fade('.sp-society', t, 0);
        t += 300;
      }
      fade('.sp-app', t);
      fade('.sp-letter, .sp-dot, .sp-app .sp-line > span, .sp-app .sp-sub', t);
      tl.call(leave, t + FIBE_MS - 500);
    };

    const playFull = (tl: Timeline) => {
      const total = (societyLogo ? SOCIETY_MS + HANDOVER_MS : 0) + FIBE_MS;
      const linesIn = (scope: string, at: number) => {
        tl.add($(`${scope} .sp-line > span`), {
          opacity: { to: [0, 1], duration: 200, ease: 'linear' },
          translateY: ['105%', '0%'], duration: 850, ease: 'outExpo', delay: stagger(110),
        }, at);
        tl.add($(`${scope} .sp-sub`), { opacity: [0, 1], translateY: ['8px', '0px'], duration: 700, ease: 'outCubic' }, at + 380);
      };

      // Corner gears turn against each other for the whole intro
      tl.add($('.sp-cog'), { opacity: [0, 1], duration: 900, ease: 'outQuad' }, 0);
      tl.add($('.sp-cog-a'), { rotate: ['-50deg', '0deg'], duration: total, ease: 'outQuad' }, 0);
      tl.add($('.sp-cog-b'), { rotate: ['60deg', '0deg'], duration: total, ease: 'outQuad' }, 0);

      let t = 0;
      if (societyLogo) {
        // 1. The gear turns into place around the emblem, then the name rises in
        const spin = SOCIETY.gearLogo ? '-150deg' : '0deg';
        tl.add($('.sp-ring'), {
          opacity: { to: [0, 1], duration: 350, ease: 'linear' },
          rotate: [spin, '0deg'], scale: [0.62, 1], duration: 1300, ease: 'outQuart',
        }, 80);
        tl.add($('.sp-disc'), {
          opacity: { to: [0, 1], duration: 300, ease: 'linear' },
          scale: [0.5, 1], duration: 950, ease: 'outQuart',
        }, 240);
        linesIn('.sp-society', 620);

        // 2. The emblem steps back and the gear opens towards the viewer…
        t = SOCIETY_MS;
        tl.add($('.sp-society .sp-line > span'), {
          translateY: '-105%', opacity: { to: 0, duration: 260, delay: 100, ease: 'linear' },
          duration: 380, ease: 'inCubic', delay: stagger(40),
        }, t - 120);
        tl.add($('.sp-society .sp-sub'), { opacity: 0, duration: 240, ease: 'linear' }, t - 120);
        tl.add($('.sp-disc'), { scale: 0.55, opacity: 0, duration: 380, ease: 'inQuad' }, t);
        tl.add($('.sp-ring'), {
          rotate: SOCIETY.gearLogo ? '80deg' : '0deg', scale: 4.2, duration: 950, ease: 'inOutCubic',
          opacity: { to: 0, duration: 520, delay: 300, ease: 'linear' },
        }, t);
        t += HANDOVER_MS;
      }

      // 3. …and the Fibe mark is drawn inside it: ribbon, wings, then the word
      tl.add($('#sp-m-ribbon .sp-draw'), { strokeDashoffset: [1, 0], duration: 800, ease: 'inOutCubic' }, t);
      tl.add($('#sp-m-wing2 .sp-draw'), { strokeDashoffset: [1, 0], duration: 650, ease: 'outCubic' }, t + 380);
      tl.add($('#sp-m-wing1 .sp-draw'), { strokeDashoffset: [1, 0], duration: 750, ease: 'outCubic' }, t + 460);
      tl.add($('.sp-letter'), {
        opacity: [0, 1], translateY: ['40%', '0%'], duration: 600, ease: 'outQuart', delay: stagger(60),
      }, t + 560);
      tl.add($('.sp-dot'), { opacity: [0, 1], translateY: ['-160%', '0%'], duration: 420, ease: 'outBounce' }, t + 900);
      linesIn('.sp-app', t + 760);

      tl.call(leave, t + FIBE_MS);
    };

    const start = () => {
      if (cancelled || leaving) return;
      intro = createTimeline();
      if (lite) playLite(intro); else playFull(intro);
    };

    // Start once the logo can actually be drawn, so the gear never turns as an empty space.
    const logos = Array.from(shutter.querySelectorAll('img')).map(img => img.decode().catch(() => undefined));
    const waitLimit = window.setTimeout(start, LOGO_WAIT_MS);
    void Promise.all(logos).then(() => {
      if (!intro) { window.clearTimeout(waitLimit); start(); }
    });

    // A click, Esc, Enter or Space goes straight to the dashboard
    const onKey = (e: KeyboardEvent) => {
      if (leaving || !['Escape', 'Enter', ' '].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation(); // must not press something on the dashboard underneath
      leave();
    };
    window.addEventListener('keydown', onKey, true);
    shutter.addEventListener('click', leave);

    return () => {
      cancelled = true;
      window.clearTimeout(waitLimit);
      window.removeEventListener('keydown', onKey, true);
      shutter.removeEventListener('click', leave);
      shutter.style.pointerEvents = '';
      exit?.revert();
      intro?.revert();
    };
  }, []);

  return (
    <div ref={shutterRef} className={`sp-shutter${dark ? ' sp-dark' : ''}`}>
      <div className="sp-scene">
        <Cog className="sp-cog-a" />
        <Cog className="sp-cog-b" />

        {societyLogo && (
          <div className="sp-lockup sp-society">
            <div className="sp-art">
              <div className={`sp-logo${SOCIETY.gearLogo ? ' sp-split' : ''}`}>
                <div className="sp-ring" style={{ height: '100%' }}><img src={societyLogo} alt="" draggable={false} /></div>
                {SOCIETY.gearLogo && <div className="sp-disc"><img src={societyLogo} alt="" draggable={false} /></div>}
              </div>
            </div>
            <div className="sp-copy">
              <div className="sp-title"><Lines text={SOCIETY.name} /></div>
              <div className="sp-sub">{SOCIETY.address.map(line => <div key={line}>{line}</div>)}</div>
            </div>
          </div>
        )}

        <div className="sp-lockup sp-app">
          <div className="sp-art"><FibeMark /></div>
          <div className="sp-copy">
            <div className="sp-title sp-title-app"><Lines text={[PRODUCT.name]} /></div>
            <div className="sp-sub">{PRODUCT.maker}</div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SplashScreen;
