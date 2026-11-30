import { useMemo, useState } from "react";

/**
 * Christmas on the website and portal: gentle snowfall, Santa's sleigh gliding past now and then, a twinkling tree
 * in the corner and a "Merry Christmas" sticker. Drawn in code (no downloads), animated with transform and opacity
 * only, never in the way of clicks, still for visitors who ask for less motion, and gone after 6 January.
 */
import { festiveHidden, hideFestive, isFestiveSeason, type FestiveMode } from "./season";

const CSS = `
.nwe-fx{position:fixed;inset:0;pointer-events:none;z-index:40;overflow:hidden}
.nwe-fx-flake{position:absolute;top:-4vh;color:#fff;text-shadow:0 0 6px rgba(79,179,232,.55);animation:nwe-fall linear infinite;will-change:transform}
.nwe-fx-flake>span{display:block;animation:nwe-sway ease-in-out infinite alternate}
@keyframes nwe-fall{to{transform:translate3d(0,112vh,0)}}
@keyframes nwe-sway{from{transform:translateX(-14px)}to{transform:translateX(14px)}}
.nwe-fx-santa{position:absolute;top:15vh;left:0;width:230px;animation:nwe-fly 46s linear infinite;animation-delay:6s;transform:translateX(-260px);filter:drop-shadow(0 6px 10px rgba(15,77,42,.25))}
@keyframes nwe-fly{0%{transform:translate3d(-260px,0,0)}2%{transform:translate3d(-240px,6px,0)}30%{transform:translate3d(calc(100vw + 40px),-46px,0)}100%{transform:translate3d(calc(100vw + 40px),-46px,0)}}
.nwe-fx-santa .bob{animation:nwe-bob 1.4s ease-in-out infinite}
@keyframes nwe-bob{50%{transform:translateY(-4px)}}
.nwe-fx-trail{animation:nwe-trail 1.2s ease-in-out infinite}
@keyframes nwe-trail{50%{opacity:.25}}
.nwe-fx-tree{position:fixed;left:14px;bottom:14px;z-index:40;pointer-events:auto}
.nwe-fx-tree .bulb{animation:nwe-twinkle 2.4s ease-in-out infinite}
@keyframes nwe-twinkle{50%{opacity:.25}}
.nwe-fx-tree .star{transform-origin:50px 12px;animation:nwe-star 3s ease-in-out infinite}
@keyframes nwe-star{50%{transform:scale(1.15);filter:drop-shadow(0 0 6px #F5B800)}}
.nwe-fx-tree .sway{transform-origin:50px 128px;animation:nwe-treesway 6s ease-in-out infinite}
@keyframes nwe-treesway{50%{transform:rotate(1.2deg)}}
.nwe-fx-tip{opacity:0;transform:translateY(6px);transition:opacity .2s,transform .2s}
.nwe-fx-tree:hover .nwe-fx-tip,.nwe-fx-tree:focus-within .nwe-fx-tip{opacity:1;transform:none}
.nwe-fx-sticker{position:absolute;top:104px;right:22px;z-index:30;pointer-events:none;animation:nwe-pop .9s cubic-bezier(.2,1.6,.4,1) both;animation-delay:.8s}
.nwe-fx-sticker .wobble{animation:nwe-wobble 5s ease-in-out infinite;transform-origin:center}
@keyframes nwe-pop{from{opacity:0;transform:scale(.3) rotate(-30deg)}to{opacity:1;transform:none}}
@keyframes nwe-wobble{0%,100%{transform:rotate(-8deg)}50%{transform:rotate(-3deg)}}
.nwe-fx-spark{animation:nwe-spark 2.2s ease-in-out infinite}
@keyframes nwe-spark{0%,100%{opacity:0;transform:scale(.4)}50%{opacity:1;transform:scale(1)}}
@media (max-width:767px){.nwe-fx-santa{width:150px;top:12vh}.nwe-fx-sticker{top:84px;right:10px}.nwe-fx-sticker svg{width:86px;height:86px}}
@media (prefers-reduced-motion:reduce){.nwe-fx *{animation:none!important}.nwe-fx-flake,.nwe-fx-santa{display:none}.nwe-fx-tree *,.nwe-fx-sticker,.nwe-fx-sticker *{animation:none!important}}
@media print{.nwe-fx,.nwe-fx-tree,.nwe-fx-sticker{display:none!important}}
`;

function Snow({ count }: { count: number }) {
  // Fixed positions per load (not per render), so flakes never jump.
  const flakes = useMemo(() => Array.from({ length: count }, (_, i) => ({
    left: (i * 97.3) % 100, size: 8 + ((i * 7) % 10), dur: 11 + ((i * 13) % 12), delay: -((i * 3.7) % 22), sway: 2.5 + ((i * 5) % 4), opacity: 0.45 + ((i * 11) % 50) / 100,
  })), [count]);
  return <>{flakes.map((f, i) => (
    <span key={i} className="nwe-fx-flake" style={{ left: `${f.left}%`, fontSize: f.size, opacity: f.opacity, animationDuration: `${f.dur}s`, animationDelay: `${f.delay}s` }} aria-hidden>
      <span style={{ animationDuration: `${f.sway}s` }}>❄</span>
    </span>
  ))}</>;
}

/** Santa's sleigh and two reindeer, drawn in the school's colours. */
function Sleigh() {
  return (
    <svg className="nwe-fx-santa" viewBox="0 0 230 80" aria-hidden>
      <g className="bob">
        {/* reindeer */}
        {[0, 42].map((x) => (
          <g key={x} transform={`translate(${x},6)`}>
            <path d="M14 30c4-8 18-10 26-6l6-6 3 2-4 7c2 3 2 7-1 9l-2 10h-3l1-9-12 1-3 9h-3l1-9c-6-1-10-4-9-8z" fill="#8B5A2B" />
            <path d="M44 18l-2-8m2 8 5-6m-7 2-5-5" stroke="#5B3A1A" strokeWidth="1.6" strokeLinecap="round" fill="none" />
            <circle cx="48" cy="23" r="1.6" fill={x === 0 ? "#E63B2E" : "#3a2410"} />
          </g>
        ))}
        <path d="M54 34 C70 38 84 40 96 42" stroke="#F5B800" strokeWidth="1.4" fill="none" />
        {/* sleigh */}
        <path d="M96 30h58c6 0 10 4 10 10v6c0 6-5 10-11 10H108c-8 0-13-6-12-14z" fill="#E63B2E" />
        <path d="M98 34h60" stroke="#F5B800" strokeWidth="2.4" />
        <path d="M92 62h76c6 0 9-4 9-9" stroke="#F5B800" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <path d="M108 56v6m40-6v6" stroke="#F5B800" strokeWidth="2" />
        {/* gift sack */}
        <path d="M150 30c-2-12 4-20 12-20s12 8 10 20z" fill="#1B7A3E" />
        <path d="M156 13c4-3 8-3 11 0" stroke="#F5B800" strokeWidth="2" fill="none" />
        {/* Santa */}
        <circle cx="124" cy="24" r="10" fill="#E63B2E" />
        <path d="M114 22h20" stroke="#fff" strokeWidth="3" />
        <circle cx="124" cy="14" r="6" fill="#F6D3B5" />
        <path d="M118 15c2 7 10 7 12 0 0 6-3 9-6 9s-6-3-6-9z" fill="#fff" />
        <path d="M117 11c1-6 13-7 15 0z" fill="#E63B2E" />
        <path d="M130 8c3-1 6 1 7 4" stroke="#E63B2E" strokeWidth="3" fill="none" strokeLinecap="round" />
        <circle cx="138" cy="12" r="2.2" fill="#fff" />
        <path d="M117 11h15" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
      </g>
      {/* sparkle trail */}
      <g className="nwe-fx-trail" fill="#F5B800">
        {[0, 1, 2, 3, 4].map((i) => <circle key={i} cx={180 + i * 10} cy={44 + (i % 2) * 6} r={2 - i * 0.3} />)}
      </g>
    </svg>
  );
}

function Tree({ onHide }: { onHide: () => void }) {
  const bulbs = [[38, 52, "#E63B2E"], [60, 58, "#F5B800"], [46, 72, "#4FB3E8"], [66, 82, "#E63B2E"], [32, 90, "#F5B800"], [54, 96, "#fff"], [72, 104, "#4FB3E8"], [40, 108, "#E63B2E"], [50, 40, "#fff"], [28, 104, "#4FB3E8"]] as const;
  return (
    <div className="nwe-fx-tree" data-testid="festive-tree">
      <div className="nwe-fx-tip pointer-events-none absolute bottom-full left-0 mb-2 w-48 rounded-xl bg-[#0F4D2A] px-3 py-2 text-xs font-semibold text-white shadow-lg">
        Season's greetings from New World Emerald!
      </div>
      <svg viewBox="0 0 100 135" className="h-[96px] w-[72px] drop-shadow-lg sm:h-[124px] sm:w-[92px]" role="img" aria-label="Christmas tree">
        <g className="sway">
          <rect x="44" y="112" width="12" height="14" rx="2" fill="#7A4B22" />
          <path d="M50 20 16 62h12L10 92h14L4 118h92L76 92h14L72 62h12z" fill="#1B7A3E" />
          <path d="M50 20 28 48h10L22 74h12L14 100" fill="none" stroke="#0F4D2A" strokeWidth="2" opacity=".5" />
          <path d="M30 60c14 6 28 6 42-2M22 86c20 8 40 8 58-2M14 108c24 8 50 8 72-2" fill="none" stroke="#F5B800" strokeWidth="1.8" strokeDasharray="1 4" strokeLinecap="round" />
          {bulbs.map(([x, y, c], i) => <circle key={i} className="bulb" cx={x} cy={y} r="3.2" fill={c} style={{ animationDelay: `${(i * 0.37) % 2.4}s` }} />)}
          <polygon className="star" points="50,3 54,12 64,12 56,18 59,28 50,22 41,28 44,18 36,12 46,12" fill="#F5B800" />
        </g>
        <rect x="18" y="118" width="20" height="14" rx="2" fill="#E63B2E" /><rect x="26" y="118" width="4" height="14" fill="#F5B800" />
        <rect x="64" y="116" width="18" height="16" rx="2" fill="#4FB3E8" /><rect x="71" y="116" width="4" height="16" fill="#fff" />
      </svg>
      <button type="button" onClick={onHide} className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-white text-xs font-bold text-[#0F4D2A] shadow ring-1 ring-black/10" aria-label="Hide Christmas decorations" data-testid="button-festive-hide">×</button>
    </div>
  );
}

/** The round "Merry Christmas & Happy New Year" sticker with confetti sparkles. */
function Sticker() {
  const sparks = [[8, 18, "#F5B800"], [104, 10, "#E63B2E"], [112, 86, "#4FB3E8"], [4, 92, "#F5B800"], [58, -4, "#fff"]] as const;
  return (
    <div className="nwe-fx-sticker" data-testid="festive-sticker" aria-hidden>
      <svg viewBox="-8 -10 132 132" width="118" height="118" className="wobble">
        {sparks.map(([x, y, c], i) => <g key={i} transform={`translate(${x} ${y})`}><path className="nwe-fx-spark" style={{ animationDelay: `${i * 0.45}s`, transformOrigin: "0 0" }} d="M0-6 1.6-1.6 6 0 1.6 1.6 0 6-1.6 1.6-6 0-1.6-1.6z" fill={c} /></g>)}
        <circle cx="58" cy="58" r="54" fill="#0F4D2A" stroke="#F5B800" strokeWidth="3" />
        <circle cx="58" cy="58" r="46" fill="none" stroke="#F5B800" strokeWidth="1" strokeDasharray="3 4" />
        <path d="M44 22c4-6 10-6 14 0 4-6 10-6 14 0-6 2-10 6-14 10-4-4-8-8-14-10z" fill="#1B7A3E" stroke="#F5B800" strokeWidth=".8" />
        <circle cx="54" cy="30" r="3" fill="#E63B2E" /><circle cx="62" cy="30" r="3" fill="#E63B2E" />
        <text x="58" y="58" textAnchor="middle" fontFamily="Georgia, 'Playfair Display', serif" fontSize="15" fontWeight="700" fill="#F5B800">Merry</text>
        <text x="58" y="75" textAnchor="middle" fontFamily="Georgia, 'Playfair Display', serif" fontSize="15" fontWeight="700" fill="#F5B800">Christmas</text>
        <text x="58" y="91" textAnchor="middle" fontFamily="Arial, sans-serif" fontSize="6.6" fontWeight="700" textLength="62" lengthAdjust="spacingAndGlyphs" fill="#fff">&amp; HAPPY NEW YEAR</text>
      </svg>
    </div>
  );
}

/** Mounted once for the whole site; `mode` is lighter in the portal. */
export default function Festive({ mode }: { mode: FestiveMode }) {
  const [hidden, setHidden] = useState(() => festiveHidden());
  if (hidden || !isFestiveSeason()) return null;
  const hide = () => { hideFestive(); setHidden(true); };
  const small = typeof window !== "undefined" && window.matchMedia?.("(max-width: 767px)").matches;
  return (
    <>
      <style>{CSS}</style>
      <div className="nwe-fx" data-testid="festive-layer" aria-hidden>
        <Snow count={mode === "lite" ? (small ? 8 : 14) : (small ? 16 : 32)} />
        {mode === "full" && <Sleigh />}
      </div>
      {mode === "full" && <Sticker />}
      <Tree onHide={hide} />
    </>
  );
}
