import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { SOURCE_KINDS, ORBIT_KINDS } from '../welcome/sources.js';
import { LOGOS, BEAM } from '../sourceLogos.jsx';

// The welcome screen's scene in a light 2D form for the Dashboard: a glass
// prism with the data sources Prism supports revolving around it on a tilted
// orbit, each sending a faint beam with a travelling point of light into the
// prism. No spectrum. Icons behind the prism pass behind it (smaller,
// dimmer); icons in front pass in front.
//
// Driven from requestAnimationFrame, writing SVG attributes directly (no React
// re-render per frame). Pauses while the tab is hidden; still under
// prefers-reduced-motion. `focus` (typing a question) speeds the orbit up and
// brightens the beams.

const W = 360, H = 230;
const C = [180, 118];          // prism core
const RX = 150, RY = 44;       // orbit ellipse
const TILT = (-9 * Math.PI) / 180;
const SPEED = 0.16;            // radians per second (~40 s a turn)

const reduceMotion = () => typeof window !== 'undefined'
  && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function orbitPoint(theta, radiusScale = 1) {
  const x = RX * radiusScale * Math.cos(theta), y = RY * radiusScale * Math.sin(theta);
  return [C[0] + x * Math.cos(TILT) - y * Math.sin(TILT), C[1] + x * Math.sin(TILT) + y * Math.cos(TILT)];
}

// Point on the quadratic curve from p0 through control q to the core.
function bezier(p0, q, t) {
  const u = 1 - t;
  return [u * u * p0[0] + 2 * u * t * q[0] + t * t * C[0], u * u * p0[1] + 2 * u * t * q[1] + t * t * C[1]];
}

export default function OrbitPrism({ focus = false }) {
  const navigate = useNavigate();
  const refs = useRef({});
  const back = useRef(null), front = useRef(null);
  const focusRef = useRef(focus);
  focusRef.current = focus;

  const items = ORBIT_KINDS.map((kind, i) => ({
    kind, ...SOURCE_KINDS[kind], color: BEAM[kind] || SOURCE_KINDS[kind].color,
    phase: (i / ORBIT_KINDS.length) * Math.PI * 2 + 0.5,
    radius: 1 - (i % 3) * 0.07,        // three slightly different rings, like the 3D scene
  }));

  useEffect(() => {
    // ang builds up frame by frame, so changing speed never makes the icons jump.
    let raf, last = performance.now(), t = 0, ang = 0, speedNow = SPEED, running = true;
    const still = reduceMotion();

    const frame = now => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const target = focusRef.current ? SPEED * 3.2 : SPEED;
      speedNow += (target - speedNow) * Math.min(1, dt * 3);   // ease between speeds
      if (!still) { t += dt; ang += dt * speedNow; }

      items.forEach((it, i) => {
        const r = refs.current[i];
        if (!r) return;
        const theta = it.phase + ang;
        const [x, y] = orbitPoint(theta, it.radius);
        const depth = (Math.sin(theta) + 1) / 2;               // 0 behind, 1 in front
        const scale = 0.72 + depth * 0.4;
        r.icon.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${scale.toFixed(3)})`);
        r.icon.style.opacity = (0.45 + depth * 0.55).toFixed(2);
        // Behind or in front of the prism.
        const wantFront = depth > 0.5;
        if (wantFront && r.icon.parentNode !== front.current) front.current.appendChild(r.icon);
        if (!wantFront && r.icon.parentNode !== back.current) back.current.appendChild(r.icon);
        // Beam into the core, bowing upward a little, and its travelling light.
        const q = [(x + C[0]) / 2, Math.min(y, C[1]) - 26];
        r.beam.setAttribute('d', `M${x.toFixed(1)},${y.toFixed(1)} Q${q[0].toFixed(1)},${q[1].toFixed(1)} ${C[0]},${C[1]}`);
        r.beam.style.opacity = ((focusRef.current ? 0.55 : 0.28) * (0.5 + depth * 0.5)).toFixed(2);
        const p = still ? 0.6 : ((t * 0.32 + i / items.length) % 1);
        const [px, py] = bezier([x, y], q, p);
        r.photon.setAttribute('cx', px.toFixed(1));
        r.photon.setAttribute('cy', py.toFixed(1));
        r.photon.style.opacity = (Math.sin(p * Math.PI) * (focusRef.current ? 1 : 0.8)).toFixed(2);
      });

      if (running && !still) raf = requestAnimationFrame(frame);
    };

    const onVis = () => {
      running = !document.hidden;
      if (running && !still) { last = performance.now(); raf = requestAnimationFrame(frame); }
      else cancelAnimationFrame(raf);
    };
    raf = requestAnimationFrame(frame);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVis);
      // Put every icon back where React rendered it before React unmounts it.
      items.forEach((_, i) => {
        const icon = refs.current[i]?.icon;
        if (icon && front.current && icon.parentNode !== front.current) front.current.appendChild(icon);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <svg className={`orbit-prism${focus ? ' focus' : ''}`} viewBox={`0 0 ${W} ${H}`} aria-label="Data sources Prism can read">
      <defs>
        <radialGradient id="op-halo">
          <stop offset="0" stopColor="#6366f1" stopOpacity="0.30" />
          <stop offset="1" stopColor="#6366f1" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="op-core">
          <stop offset="0" stopColor="#fff" stopOpacity="0.95" />
          <stop offset="0.4" stopColor="#c7d2fe" stopOpacity="0.45" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="op-glass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#c7d2fe" stopOpacity="0.22" />
          <stop offset="0.6" stopColor="#1c2030" stopOpacity="0.35" />
          <stop offset="1" stopColor="#60a5fa" stopOpacity="0.18" />
        </linearGradient>
      </defs>

      <circle cx={C[0]} cy={C[1]} r="120" fill="url(#op-halo)" className="op-halo" />

      {/* Faint orbit guide. */}
      <ellipse cx={C[0]} cy={C[1]} rx={RX} ry={RY} transform={`rotate(${(TILT * 180) / Math.PI} ${C[0]} ${C[1]})`}
        fill="none" stroke="rgba(148,163,184,0.10)" strokeDasharray="2 5" />

      {/* Beams and their travelling light. */}
      {items.map((it, i) => (
        <g key={`b-${it.kind}`}>
          <path ref={el => { refs.current[i] = { ...(refs.current[i] || {}), beam: el }; }}
            fill="none" stroke={it.color} strokeWidth="1.1" />
          <circle ref={el => { refs.current[i] = { ...(refs.current[i] || {}), photon: el }; }}
            r="2.2" fill="#fff" className="op-photon" style={{ '--c': it.color }} />
        </g>
      ))}

      {/* Icons behind the prism. */}
      <g ref={back} />

      {/* The prism. */}
      <g className="op-prism">
        <polygon points={`${C[0]},${C[1] - 70} ${C[0] + 60},${C[1] + 36} ${C[0] - 60},${C[1] + 36}`}
          fill="url(#op-glass)" stroke="rgba(230,236,255,0.8)" strokeWidth="1.4" strokeLinejoin="round" />
        <polyline points={`${C[0]},${C[1] - 70} ${C[0] + 6},${C[1] + 36}`} stroke="rgba(255,255,255,0.12)" strokeWidth="1" fill="none" />
        <circle cx={C[0]} cy={C[1] - 4} r="30" fill="url(#op-core)" className="op-core" />
      </g>

      {/* Icons in front of the prism. Every icon starts here; the animation
          moves each one behind or in front as it travels round. */}
      <g ref={front}>
        {items.map((it, i) => (
          <g key={it.kind}
            ref={el => { refs.current[i] = { ...(refs.current[i] || {}), icon: el }; }}
            className="op-icon" style={{ '--c': it.color }}
            role="link" tabIndex={0} aria-label={`${it.label}: ${it.hint}`}
            onClick={() => navigate(it.to)}
            onKeyDown={e => { if (e.key === 'Enter') navigate(it.to); }}
            transform={`translate(${orbitPoint(it.phase, it.radius).map(v => v.toFixed(1)).join(' ')})`}>
            <title>{`${it.label} · ${it.hint}`}</title>
            <rect x="-15" y="-15" width="30" height="30" rx="8.5" className="op-tile lt-bg" />
            <g transform="translate(-9.5 -9.5) scale(0.79)">{LOGOS[it.kind]}</g>
          </g>
        ))}
      </g>
    </svg>
  );
}
