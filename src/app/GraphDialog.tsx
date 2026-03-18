"use client";

import { useEffect, useRef, useState } from "react";
import { CACHE_KEYS, CACHE_KEY_PATTERNS, RELATED_KEYS } from "@/lib/constants";

type StoreSnapshot = Record<string, { value: unknown; ttl: number; age: number }>;
type CacheKeyConfig = typeof CACHE_KEYS[number];

// ─── Layout ───────────────────────────────────────────────────────────────────
//
//   user-org ──── org-members ──── org-ordering
//       │                               │
//   rls-client-access ── rls-account-access    client-feed-list
//

const NODE_W   = 148;
const NODE_H   = 56;
const BTN_H    = 30;
const BTN_GAP  = 5;  // gap between node bottom and button row
const HOVER_H  = NODE_H + BTN_GAP + BTN_H; // total hover-sensitive area
const SVG_W    = 800;
const SVG_H    = 390;

const POSITIONS: Record<string, { x: number; y: number }> = {
  "user-org":           { x:  20, y:  50 },
  "org-members":        { x: 220, y:  50 },
  "org-ordering":       { x: 420, y:  50 },
  "rls-client-access":  { x:  20, y: 230 },
  "rls-account-access": { x: 260, y: 230 },
  "client-feed-list":   { x: 590, y: 230 },
};

function getPos(key: string, idx: number) {
  return POSITIONS[key] ?? { x: 20 + (idx % 4) * 195, y: 50 + Math.floor(idx / 4) * 200 };
}

// ─── Edges ────────────────────────────────────────────────────────────────────

function buildEdges() {
  const seen = new Set<string>();
  const edges: { from: string; to: string }[] = [];
  for (const [from, tos] of Object.entries(RELATED_KEYS)) {
    for (const to of tos) {
      const id = [from, to].sort().join("||");
      if (!seen.has(id)) { seen.add(id); edges.push({ from, to }); }
    }
  }
  return edges;
}
const EDGES = buildEdges();
const KEY_INDEX = Object.fromEntries(CACHE_KEYS.map((c, i) => [c.key, i]));

function nodeCenter(key: string) {
  const idx = KEY_INDEX[key] ?? 0;
  const p   = getPos(key, idx);
  return { cx: p.x + NODE_W / 2, cy: p.y + NODE_H / 2 };
}

function clippedLine(from: string, to: string) {
  const a = nodeCenter(from), b = nodeCenter(to);
  const dx = b.cx - a.cx, dy = b.cy - a.cy;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len === 0) return { x1: a.cx, y1: a.cy, x2: b.cx, y2: b.cy };
  const pad = 10;
  return { x1: a.cx + (dx/len)*pad, y1: a.cy + (dy/len)*pad, x2: b.cx - (dx/len)*pad, y2: b.cy - (dy/len)*pad };
}

// ─── Themes ───────────────────────────────────────────────────────────────────

type Theme = { border: string; bg: string; text: string; dot: string; bgDark: string; borderDark: string; textDark: string; dotDark: string };

const T: Record<string, Theme> = {
  deleted:   { border:"#fca5a5", bg:"#fef2f2", text:"#991b1b", dot:"#f87171",  borderDark:"#7f1d1d", bgDark:"#1c0505", textDark:"#fca5a5", dotDark:"#ef4444" },
  cascaded:  { border:"#c4b5fd", bg:"#faf5ff", text:"#6b21a8", dot:"#c084fc",  borderDark:"#4c1d95", bgDark:"#0f0a1a", textDark:"#c4b5fd", dotDark:"#a855f7" },
  cached:    { border:"#86efac", bg:"#f0fdf4", text:"#166534", dot:"#4ade80",  borderDark:"#166534", bgDark:"#031a0a", textDark:"#86efac", dotDark:"#22c55e" },
  default:   { border:"#e5e7eb", bg:"#fafafa", text:"#525252", dot:"#d4d4d4",  borderDark:"#262626", bgDark:"#111111", textDark:"#a1a1a1", dotDark:"#404040" },
};

function isCachedKey(key: string, store: StoreSnapshot) {
  return Object.keys(store).some(k => k.startsWith(CACHE_KEY_PATTERNS[key]));
}

// ─── Types ────────────────────────────────────────────────────────────────────

type Props = {
  open: boolean;
  onClose: () => void;
  store: StoreSnapshot;
  lastAffectedKeys: string[];
  onGet: (cfg: CacheKeyConfig) => void;
  onDel: (cfg: CacheKeyConfig) => void;
  loading: string | null;
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function GraphDialog({ open, onClose, store, lastAffectedKeys, onGet, onDel, loading }: Props) {
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);

  if (!open) return null;

  const highlighted = hoveredNode ? new Set([hoveredNode, ...(RELATED_KEYS[hoveredNode] ?? [])]) : new Set<string>();

  return (
    <div
      ref={overlayRef}
      onClick={(e) => { if (e.target === overlayRef.current) onClose(); }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px]"
    >
      <div className="bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-[12px] shadow-2xl w-full max-w-[860px] mx-4 overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
          <div>
            <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 tracking-tight">Cache Relation Graph</p>
            <p className="text-[11px] text-neutral-400 mt-0.5">Hover a node to see connections and trigger GET / DEL</p>
          </div>
          <button onClick={onClose} className="w-7 h-7 flex items-center justify-center rounded-[6px] text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors text-xl leading-none">×</button>
        </div>

        {/* Graph */}
        <div className="px-5 pt-6 pb-3 overflow-x-auto">
          <svg
            viewBox={`0 0 ${SVG_W} ${SVG_H}`}
            width="100%"
            style={{ minWidth: 560 }}
            className="select-none overflow-visible"
          >
            <defs>
              <marker id="g-arr-d"  markerWidth="7" markerHeight="7" refX="5" refY="3.5" orient="auto"><path d="M0,0 L0,7 L7,3.5 z" fill="#d4d4d4"/></marker>
              <marker id="g-arr-dk" markerWidth="7" markerHeight="7" refX="5" refY="3.5" orient="auto"><path d="M0,0 L0,7 L7,3.5 z" fill="#404040"/></marker>
              <marker id="g-arr-a"  markerWidth="7" markerHeight="7" refX="5" refY="3.5" orient="auto"><path d="M0,0 L0,7 L7,3.5 z" fill="#a78bfa"/></marker>
              <marker id="g-arr-r"  markerWidth="7" markerHeight="7" refX="5" refY="3.5" orient="auto"><path d="M0,0 L0,7 L7,3.5 z" fill="#f87171"/></marker>
            </defs>

            {/* Edges */}
            {EDGES.map(({ from, to }) => {
              const { x1, y1, x2, y2 } = clippedLine(from, to);
              const isActive   = !!hoveredNode && (hoveredNode === from || hoveredNode === to);
              const isAffected = lastAffectedKeys.some(k => k.startsWith(CACHE_KEY_PATTERNS[from])) &&
                                 lastAffectedKeys.some(k => k.startsWith(CACHE_KEY_PATTERNS[to]));
              return (
                <line
                  key={`${from}--${to}`}
                  x1={x1} y1={y1} x2={x2} y2={y2}
                  stroke={isActive ? "#a78bfa" : isAffected ? "#f87171" : undefined}
                  strokeWidth={isActive || isAffected ? 1.5 : 1}
                  strokeDasharray={isActive ? "5 3" : undefined}
                  markerEnd={isActive ? "url(#g-arr-a)" : isAffected ? "url(#g-arr-r)" : "url(#g-arr-d)"}
                  markerStart={isActive ? "url(#g-arr-a)" : isAffected ? "url(#g-arr-r)" : "url(#g-arr-d)"}
                  className={!isActive && !isAffected ? "stroke-neutral-200 dark:stroke-neutral-700" : ""}
                  style={{ transition: "stroke 0.15s" }}
                />
              );
            })}

            {/* Nodes */}
            {CACHE_KEYS.map((cfg, idx) => {
              const key  = cfg.key;
              const pos  = getPos(key, idx);
              const cx   = pos.x;
              const cy   = pos.y;
              const isHovered   = hoveredNode === key;
              const isConnected = highlighted.has(key) && !isHovered;
              const cached = isCachedKey(key, store);
              // Only show deleted/cascaded state if the key isn't already back in cache
              const wasDeleted  = !cached && lastAffectedKeys.some(k => k.startsWith(CACHE_KEY_PATTERNS[key]));
              const wasCascaded = !cached && !wasDeleted && lastAffectedKeys.length > 0 &&
                lastAffectedKeys.some(k => {
                  const src = Object.entries(CACHE_KEY_PATTERNS).find(([, v]) => k.startsWith(v))?.[0];
                  return src && RELATED_KEYS[src]?.includes(key);
                });

              const t = wasDeleted ? T.deleted : wasCascaded ? T.cascaded : cached ? T.cached : T.default;

              const isLoadingGet = loading === key;
              const isLoadingDel = loading === `del-${key}`;
              const anyLoading   = loading !== null;

              return (
                <g
                  key={key}
                  style={{ cursor: "default" }}
                  onMouseEnter={() => setHoveredNode(key)}
                  onMouseLeave={(e) => {
                    // Only clear if we're leaving the whole group — not moving to child foreignObject
                    const related = e.currentTarget;
                    const to = e.relatedTarget as Node | null;
                    if (!related.contains(to)) setHoveredNode(null);
                  }}
                >
                  {/* shadow */}
                  <rect x={cx+1} y={cy+2} width={NODE_W} height={NODE_H} rx={8} fill="black" opacity={0.04} />

                  {/* hover outline — white 30% */}
                  {isHovered && (
                    <rect x={cx-2} y={cy-2} width={NODE_W+4} height={NODE_H+4} rx={10} fill="none" stroke="white" strokeWidth={2} strokeOpacity={0.3} />
                  )}
                  {/* connected outline — blue */}
                  {isConnected && !isHovered && (
                    <rect x={cx-2} y={cy-2} width={NODE_W+4} height={NODE_H+4} rx={10} fill="none" stroke="#60a5fa" strokeWidth={2} strokeOpacity={0.7} />
                  )}

                  {/* box light */}
                  <rect x={cx} y={cy} width={NODE_W} height={NODE_H} rx={8} fill={t.bg} stroke={t.border} strokeWidth={1.5} className="dark:hidden" style={{ transition: "fill 0.15s, stroke 0.15s" }} />
                  {/* box dark */}
                  <rect x={cx} y={cy} width={NODE_W} height={NODE_H} rx={8} fill={t.bgDark} stroke={t.borderDark} strokeWidth={1.5} className="hidden dark:block" style={{ transition: "fill 0.15s, stroke 0.15s" }} />

                  {/* status dot */}
                  <circle cx={cx+14} cy={cy+NODE_H/2} r={4} fill={t.dot}     className="dark:hidden" style={{ transition: "fill 0.15s" }} />
                  <circle cx={cx+14} cy={cy+NODE_H/2} r={4} fill={t.dotDark} className="hidden dark:block" style={{ transition: "fill 0.15s" }} />

                  {/* label */}
                  <text x={cx+26} y={cy+NODE_H/2-5} fontSize={10} fontWeight={600} fill={t.text}     className="dark:hidden" style={{ transition: "fill 0.15s" }}>{cfg.label}</text>
                  <text x={cx+26} y={cy+NODE_H/2-5} fontSize={10} fontWeight={600} fill={t.textDark} className="hidden dark:block" style={{ transition: "fill 0.15s" }}>{cfg.label}</text>

                  {/* prefix */}
                  <text x={cx+26} y={cy+NODE_H/2+9} fontSize={9} fontFamily="monospace" fill={t.text}     opacity={0.5} className="dark:hidden">{CACHE_KEY_PATTERNS[key]}:*</text>
                  <text x={cx+26} y={cy+NODE_H/2+9} fontSize={9} fontFamily="monospace" fill={t.textDark} opacity={0.5} className="hidden dark:block">{CACHE_KEY_PATTERNS[key]}:*</text>

                  {/* Transparent bridge rect fills the gap between node and buttons so hover doesn't break */}
                  <rect x={cx} y={cy + NODE_H} width={NODE_W} height={BTN_GAP + BTN_H} fill="transparent" />

                  {/* GET / DEL buttons */}
                  <foreignObject
                    x={cx} y={cy + NODE_H + BTN_GAP}
                    width={NODE_W} height={BTN_H}
                    style={{ opacity: isHovered ? 1 : 0, pointerEvents: isHovered ? "auto" : "none", transition: "opacity 0.1s" }}
                  >
                    {/* @ts-expect-error xmlns on div inside foreignObject */}
                    <div xmlns="http://www.w3.org/1999/xhtml" style={{ display: "flex", gap: 5, width: "100%", height: "100%" }}>
                      <style>{`
                        .g-btn { flex: 1; height: 100%; font-size: 11px; font-family: ui-monospace, monospace; font-weight: 600; border-radius: 6px; border: 1px solid; cursor: pointer; transition: background 0.1s; }
                        .g-btn:disabled { opacity: 0.4; cursor: not-allowed; }
                        .g-btn-get { background: #fafafa; color: #404040; border-color: #d4d4d4; }
                        .g-btn-get:hover:not(:disabled) { background: #f0f0f0; }
                        .g-btn-del { background: #fef2f2; color: #991b1b; border-color: #fca5a5; }
                        .g-btn-del:hover:not(:disabled) { background: #fee2e2; }
                        @media (prefers-color-scheme: dark) {
                          .g-btn-get { background: #171717; color: #a1a1a1; border-color: #262626; }
                          .g-btn-get:hover:not(:disabled) { background: #1f1f1f; }
                          .g-btn-del { background: #1c0505; color: #fca5a5; border-color: #7f1d1d; }
                          .g-btn-del:hover:not(:disabled) { background: #2a0808; }
                        }
                      `}</style>
                      <button className="g-btn g-btn-get" disabled={anyLoading} onClick={(e) => { e.stopPropagation(); onGet(cfg); }}>
                        {isLoadingGet ? "···" : "GET"}
                      </button>
                      <button className="g-btn g-btn-del" disabled={anyLoading} onClick={(e) => { e.stopPropagation(); onDel(cfg); }}>
                        {isLoadingDel ? "···" : "DEL"}
                      </button>
                    </div>
                  </foreignObject>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-4 border-t border-neutral-100 dark:border-neutral-800">
          {[
            { dot: "bg-emerald-400",                      label: "Cached" },
            { dot: "bg-neutral-300 dark:bg-neutral-600",  label: "Empty" },
            { dot: "bg-blue-400",                         label: "Connected to hovered" },
            { dot: "bg-red-400",                          label: "Deleted" },
            { dot: "bg-purple-400",                       label: "Cascade-invalidated" },
          ].map(({ dot, label }) => (
            <div key={label} className="flex items-center gap-1.5">
              <div className={`w-2 h-2 rounded-full flex-shrink-0 ${dot}`} />
              <span className="text-[11px] text-neutral-400">{label}</span>
            </div>
          ))}
        </div>

      </div>
    </div>
  );
}
