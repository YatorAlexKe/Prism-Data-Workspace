import { useEffect, useRef, useState } from 'react';

// Loading animation. A steady beam of white light strikes a prism that turns
// while Prism works; each time a face lines up with the beam a faint flicker
// of colour slips through. When the answer is ready (`done`), the prism eases
// into line and the light splits into the full spectrum — the result.
//
// The turning is driven from requestAnimationFrame (not CSS) so it can ease
// to a stop from wherever it is. SVG attributes are set directly, so React
// doesn't re-render per frame. Still under prefers-reduced-motion.

const SPECTRUM = ['#ef4444', '#f97316', '#facc15', '#4ade80', '#38bdf8', '#818cf8', '#c084fc'];

// Geometry (viewBox 0 0 360 180). The prism is equilateral, so it looks the
// same every 120°; CENTRE is its centroid, the point it turns about.
const TRI = '182,38 230,124 134,124';
const CENTRE = [182, 95.33];
const IN = [152, 92];    // on the left face: (182,38)→(134,124) at y=92
const OUT = [214, 96];   // on the right face: (182,38)→(230,124) at y=96
const SPEED = 110;       // degrees per second while working
const SETTLE_MS = 480;   // easing into line when the answer arrives
export const FINISH_MS = 950;   // how long the finished frame shows before the result

const reduceMotion = () => typeof window !== 'undefined'
  && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function stagesFor(mode, table) {
  if (mode === 'saved') {
    return [[0, 'Opening the saved query'], [1.5, 'Running it on the latest data'], [8, 'Still running']];
  }
  const where = table ? `Looking through ${table}` : 'Looking through your data';
  return [
    [0, 'Reading your question'],
    [2.5, where],
    [6, 'Writing the SQL'],
    [16, 'Checking the query and running it'],
    [28, 'Still working — local models take a little longer'],
    [50, 'Waking the model up (the first question after a break is slowest)'],
  ];
}

export default function PrismLoader({ mode = 'ask', table, done = false }) {
  const [elapsed, setElapsed] = useState(0);
  const [settled, setSettled] = useState(false);
  const rotRef = useRef(null);
  const fanRef = useRef(null);
  const angle = useRef(-18);

  // Seconds counter (stops once the answer is in).
  useEffect(() => {
    if (done) return;
    const start = performance.now() - elapsed * 1000;
    const id = setInterval(() => setElapsed((performance.now() - start) / 1000), 250);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);

  // Turning, then settling.
  useEffect(() => {
    const g = rotRef.current, fan = fanRef.current;
    if (!g || !fan) return;
    const put = a => g.setAttribute('transform', `rotate(${a} ${CENTRE[0]} ${CENTRE[1]})`);

    if (reduceMotion()) {
      angle.current = 0; put(0);
      if (done) setSettled(true);
      return;
    }

    let raf, last = performance.now();
    if (!done) {
      const tick = now => {
        angle.current += ((now - last) / 1000) * SPEED;
        last = now;
        put(angle.current);
        // A flicker of colour each time a face lines up with the beam.
        const off = ((angle.current % 120) + 120) % 120;
        const d = Math.min(off, 120 - off);
        fan.style.opacity = String(Math.max(0, 1 - d / 9) * 0.4);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    }

    // Done: ease forward to the next lined-up angle, then split the light.
    const from = angle.current;
    let to = Math.ceil(from / 120) * 120;
    if (to - from < 25) to += 120;          // never a jerky little nudge
    const t0 = performance.now();
    const ease = t => 1 - Math.pow(1 - t, 3);
    const step = now => {
      const t = Math.min(1, (now - t0) / SETTLE_MS);
      angle.current = from + (to - from) * ease(t);
      put(angle.current);
      fan.style.opacity = String(0.4 * (1 - t));
      if (t < 1) raf = requestAnimationFrame(step);
      else { fan.style.opacity = ''; setSettled(true); }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [done]);

  const stages = stagesFor(mode, table);
  let step = 0;
  stages.forEach(([t], i) => { if (elapsed >= t) step = i; });
  const label = done ? 'Here’s your answer' : stages[step][1];
  const barCount = mode === 'saved' ? 2 : 4;

  const fanTop = 30, fanBottom = 162, edge = 360;
  const bandH = (fanBottom - fanTop) / SPECTRUM.length;

  return (
    <div className={`prism-loader${settled ? ' pl-settled' : ''}${done ? ' pl-done' : ''}`} role="status" aria-live="polite">
      <svg className="pl-svg" viewBox="0 0 360 180" aria-hidden="true">
        <defs>
          {/* userSpaceOnUse: a box-relative gradient vanishes on a horizontal line (zero-height box). */}
          <linearGradient id="pl-beam" gradientUnits="userSpaceOnUse" x1="-10" y1="0" x2={IN[0]} y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.7" stopColor="#fff" stopOpacity="0.75" />
            <stop offset="1" stopColor="#fff" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="pl-glass" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.16" />
            <stop offset="0.55" stopColor="#9ca3af" stopOpacity="0.05" />
            <stop offset="1" stopColor="#60a5fa" stopOpacity="0.12" />
          </linearGradient>
          <radialGradient id="pl-core">
            <stop offset="0" stopColor="#fff" stopOpacity="0.9" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
          {SPECTRUM.map((c, i) => (
            <linearGradient key={c} id={`pl-band-${i}`} x1="0" x2="1">
              <stop offset="0" stopColor={c} stopOpacity="0.95" />
              <stop offset="1" stopColor={c} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>

        {/* The spectrum: a faint flicker while turning, the full fan once settled. */}
        <g className="pl-fan" ref={fanRef} style={{ opacity: 0 }}>
          {SPECTRUM.map((c, i) => (
            <polygon
              key={c}
              className="pl-band"
              style={{ animationDelay: `${i * 0.05}s` }}
              points={`${OUT[0]},${OUT[1] - 1 + i * 0.35} ${edge},${fanTop + i * bandH} ${edge},${fanTop + (i + 1) * bandH} ${OUT[0]},${OUT[1] + i * 0.35}`}
              fill={`url(#pl-band-${i})`}
            />
          ))}
        </g>

        {/* The steady incoming beam. */}
        <g className="pl-beam">
          <line x1="-10" y1={IN[1]} x2={IN[0]} y2={IN[1]} stroke="url(#pl-beam)" strokeWidth="3" strokeLinecap="round" />
          <line x1="-10" y1={IN[1]} x2={IN[0]} y2={IN[1]} stroke="url(#pl-beam)" strokeWidth="9" strokeOpacity="0.12" strokeLinecap="round" />
        </g>

        {/* Light crossing the glass, once lined up. */}
        <line className="pl-inner" x1={IN[0]} y1={IN[1]} x2={OUT[0]} y2={OUT[1]} stroke="#fff" strokeWidth="2" strokeLinecap="round" />

        {/* The prism, turned by the effect above. */}
        <g ref={rotRef} className="pl-prism" transform={`rotate(-18 ${CENTRE[0]} ${CENTRE[1]})`}>
          <polygon points={TRI} fill="url(#pl-glass)" stroke="rgba(255,255,255,0.75)" strokeWidth="1.4" strokeLinejoin="round" />
          <polyline points="182,38 186,124" stroke="rgba(255,255,255,0.10)" strokeWidth="1" fill="none" />
        </g>

        <circle className="pl-glint" cx={IN[0]} cy={IN[1]} r="10" fill="url(#pl-core)" />
        <circle className="pl-glint pl-glint-out" cx={OUT[0]} cy={OUT[1]} r="8" fill="url(#pl-core)" />
      </svg>

      <div className="pl-text">
        {done && <span className="pl-check" aria-hidden="true">✓</span>}
        <span key={label} className="pl-label">{label}</span>
        <span className="pl-time">{Math.floor(elapsed)}s</span>
      </div>
      <div className="pl-steps" aria-hidden="true">
        {stages.slice(0, barCount).map((s, i) => (
          <i key={s[1]} className={done || i < step ? 'done' : i === step ? 'now' : ''} />
        ))}
      </div>
    </div>
  );
}
