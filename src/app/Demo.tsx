"use client";

import { useState, useCallback, useEffect } from "react";
import GraphDialog from "./GraphDialog";
import { CACHE_KEYS, RELATED_KEYS } from "@/lib/constants";

type LogEntry = {
  id: string;
  type: "hit" | "miss" | "set" | "del" | "cascade";
  key: string;
  message: string;
  timestamp: number;
};

type StoreSnapshot = Record<string, { value: unknown; ttl: number; age: number }>;
type ApiResult = {
  source?: "cache" | "db";
  data?: unknown;
  key?: string;
  deleted?: string[];
  cascadeDeleted?: string[];
  relatedKeys?: string[];
  error?: string;
};

const LOG_META = {
  hit:     { label: "HIT",     dot: "bg-emerald-400", pill: "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800" },
  miss:    { label: "MISS",    dot: "bg-amber-400",   pill: "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800" },
  set:     { label: "SET",     dot: "bg-blue-400",    pill: "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800" },
  del:     { label: "DEL",     dot: "bg-red-400",     pill: "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800" },
  cascade: { label: "CASCADE", dot: "bg-purple-400",  pill: "bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800" },
};

function timeAgo(ts: number) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  return `${Math.round(s / 60)}m ago`;
}

// Plain pre for dynamic output (JSON) — no async needed
function PlainCodeBlock({ children }: { children: string }) {
  return (
    <pre className="text-xs leading-relaxed bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-[8px] p-4 overflow-x-auto font-mono text-neutral-700 dark:text-neutral-300 my-4">
      {children}
    </pre>
  );
}

export default function Demo() {
  const [log, setLog]               = useState<LogEntry[]>([]);
  const [store, setStore]           = useState<StoreSnapshot>({});
  const [lastResult, setLastResult] = useState<ApiResult | null>(null);
  const [loading, setLoading]       = useState<string | null>(null);
  const [activeKey, setActiveKey]   = useState<string | null>(null);
  const [graphOpen, setGraphOpen]   = useState(false);
  const [lastAffectedKeys, setLastAffectedKeys] = useState<string[]>([]);

  const refreshLog = useCallback(async () => {
    const res = await fetch("/api/cache?action=log");
    const json = await res.json();
    setLog(json.log ?? []);
    setStore(json.store ?? {});
  }, []);

  useEffect(() => { refreshLog(); }, [refreshLog]);

  async function doGet(cfg: typeof CACHE_KEYS[number]) {
    setLoading(cfg.key); setActiveKey(cfg.key);
    setLastAffectedKeys([]);
    const p = new URLSearchParams({ key: cfg.key, id: cfg.id });
    if (cfg.id2) p.set("id2", cfg.id2);
    const res = await fetch(`/api/cache?${p}`);
    setLastResult(await res.json());
    await refreshLog();
    setLoading(null);
  }

  async function doDel(cfg: typeof CACHE_KEYS[number]) {
    setLoading(`del-${cfg.key}`); setActiveKey(cfg.key);
    const p = new URLSearchParams({ key: cfg.key, id: cfg.id });
    const res = await fetch(`/api/cache?${p}`, { method: "DELETE" });
    const json = await res.json();
    setLastResult(json);
    setLastAffectedKeys([...(json.deleted ?? []), ...(json.cascadeDeleted ?? [])]);
    await refreshLog();
    setLoading(null);
  }

  async function doReset() {
    setLoading("reset");
    await fetch("/api/cache?action=reset");
    setLastResult(null); setActiveKey(null); setLastAffectedKeys([]);
    await refreshLog();
    setLoading(null);
  }

  function isCached(pattern: string): boolean {
    const prefix = pattern.split(":")[0];
    return Object.keys(store).some(k => k.startsWith(prefix));
  }

  return (
    <section className="mb-12">
      <h2 className="text-sm font-semibold text-neutral-800 dark:text-neutral-200 mb-2 tracking-tight">
        Live demo
      </h2>
      <p className="text-sm leading-7 text-neutral-500 dark:text-neutral-400 mb-6">
        The buttons below are wired to a real Next.js API route using an in-memory store (simulating Redis).
        <span className="font-mono text-[11px] ml-1 bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 px-1.5 py-0.5 rounded">GET</span> — first call hits the DB and populates the cache; subsequent calls are cache hits.{" "}
        <span className="font-mono text-[11px] bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 px-1.5 py-0.5 rounded border border-red-200 dark:border-red-800">DEL</span> — invalidates the key and cascades to related keys.
      </p>

      {/* Relation diagram */}
      <div className="mb-6 p-4 rounded-[8px] bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
        <p className="text-[10px] font-mono text-neutral-400 mb-3 uppercase tracking-wider">Relation graph</p>
        <div className="flex flex-wrap gap-2">
          {Object.entries(RELATED_KEYS).map(([k, v]) => (
            <div key={k} className="text-[11px] font-mono text-neutral-600 dark:text-neutral-400">
              <span className="text-neutral-800 dark:text-neutral-200">{k}</span>
              {v.length > 0 && <span className="text-neutral-400"> → {v.join(", ")}</span>}
            </div>
          ))}
        </div>
      </div>

      {/* Cache key rows */}
      <div className="space-y-2 mb-6">
        {CACHE_KEYS.map((cfg) => {
          const cached  = isCached(cfg.pattern);
          const related = RELATED_KEYS[cfg.key];
          return (
            <div
              key={cfg.key}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-[8px] border transition-all ${
                activeKey === cfg.key
                  ? "border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-900"
                  : "border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950"
              }`}
            >
              <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 transition-colors ${cached ? "bg-emerald-400" : "bg-neutral-300 dark:bg-neutral-600"}`} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-medium text-neutral-800 dark:text-neutral-200">{cfg.label}</span>
                  <code className="text-[10px] font-mono text-neutral-400 bg-neutral-100 dark:bg-neutral-900 px-1.5 py-0.5 rounded">{cfg.pattern}</code>
                  <code className="text-[10px] font-mono text-neutral-400">TTL {cfg.ttl}</code>
                  {cached && <span className="text-[10px] font-mono bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 px-1.5 py-0.5 rounded">cached</span>}
                </div>
                <p className="text-[11px] text-neutral-400 mt-0.5">{cfg.description}</p>
                {related.length > 0 && (
                  <p className="text-[10px] font-mono text-neutral-400 mt-0.5">related → {related.join(", ")}</p>
                )}
              </div>
              <div className="flex gap-1.5 flex-shrink-0">
                <button
                  onClick={() => doGet(cfg)}
                  disabled={loading !== null}
                  className="text-[11px] font-mono px-2.5 py-1.5 rounded-[6px] border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors disabled:opacity-40"
                >
                  {loading === cfg.key ? "···" : "GET"}
                </button>
                <button
                  onClick={() => doDel(cfg)}
                  disabled={loading !== null}
                  className="text-[11px] font-mono px-2.5 py-1.5 rounded-[6px] border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 hover:opacity-80 transition-colors disabled:opacity-40"
                >
                  {loading === `del-${cfg.key}` ? "···" : "DEL"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Last result */}
      {lastResult && (
        <div className="mb-6">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">Last Response</span>
            {lastResult.source && (
              <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                lastResult.source === "cache"
                  ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                  : "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800"
              }`}>
                {lastResult.source === "cache" ? "from cache" : "from db"}
              </span>
            )}
          </div>
          <PlainCodeBlock>{JSON.stringify(lastResult, null, 2)}</PlainCodeBlock>
        </div>
      )}

      {/* Operation log */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">Operation Log</span>
          <div className="flex gap-2">
            <button
              onClick={() => setGraphOpen(true)}
              className="text-[11px] px-2.5 py-1 rounded-[6px] border border-violet-200 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 hover:opacity-80 transition-colors"
            >
              See visualization
            </button>
            <button
              onClick={doReset}
              disabled={loading !== null}
              className="text-[11px] px-2.5 py-1 rounded-[6px] border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors disabled:opacity-40"
            >
              Reset
            </button>
          </div>
        </div>

        {log.length === 0 ? (
          <div className="text-xs text-neutral-400 py-8 text-center border border-dashed border-neutral-200 dark:border-neutral-800 rounded-[8px]">
            No operations yet — try GET or DEL on any key above.
          </div>
        ) : (
          <div className="space-y-1">
            {log.slice(0, 15).map((entry) => {
              const meta = LOG_META[entry.type];
              return (
                <div key={entry.id} className={`flex items-start gap-2.5 px-3 py-2 rounded-[6px] border text-xs ${meta.pill}`}>
                  <div className={`w-1.5 h-1.5 rounded-full mt-[3px] flex-shrink-0 ${meta.dot}`} />
                  <div className="flex-1 min-w-0">
                    <span className="font-mono font-semibold mr-2">{meta.label}</span>
                    <code className="font-mono mr-2 opacity-80">{entry.key}</code>
                    <span className="opacity-70">{entry.message}</span>
                  </div>
                  <span className="text-[10px] opacity-50 flex-shrink-0 mt-0.5 font-mono">{timeAgo(entry.timestamp)}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <GraphDialog
        open={graphOpen}
        onClose={() => setGraphOpen(false)}
        store={store}
        lastAffectedKeys={lastAffectedKeys}
        onGet={doGet}
        onDel={doDel}
        loading={loading}
      />
    </section>
  );
}
