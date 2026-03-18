import { NextRequest, NextResponse } from "next/server";
import { CACHE_KEY_PATTERNS, RELATED_KEYS, TTL_MAP } from "@/lib/constants";

// ─── In-memory cache (simulates Redis) ───────────────────────────────────────

type CacheEntry = {
  value: unknown;
  setAt: number;
  ttl: number;
};

// Module-level map persists across requests in dev
const store: Map<string, CacheEntry> = new Map();

type LogEntry = {
  id: string;
  type: "hit" | "miss" | "set" | "del" | "cascade";
  key: string;
  message: string;
  timestamp: number;
};

const opLog: LogEntry[] = [];

function addLog(entry: Omit<LogEntry, "id" | "timestamp">) {
  opLog.unshift({ ...entry, id: Math.random().toString(36).slice(2), timestamp: Date.now() });
  if (opLog.length > 50) opLog.pop();
}

// ─── Dummy DB data ────────────────────────────────────────────────────────────

const DB: Record<string, unknown> = {
  "userOrg:user1":                 { orgId: "org1", name: "Acme Corp", role: "admin" },
  "orgMembers:org1":               [
    { id: "user1", name: "Alice", email: "alice@acme.com", role: "admin" },
    { id: "user2", name: "Bob",   email: "bob@acme.com",   role: "member" },
  ],
  "orgOrdering:org1":              ["client3", "client1", "client2"],
  "rlsClientAccess:user1:client1": true,
  "rlsAccountAccess:user1:acct1":  true,
  "clientFeedList:client1":        [
    { id: "acct1", name: "Chase Checking", balance: 12400 },
    { id: "acct2", name: "Chase Savings",  balance: 5200  },
  ],
};

// ─── Cache helpers ────────────────────────────────────────────────────────────

function cacheGet(key: string): unknown | null {
  const e = store.get(key);
  if (!e) return null;
  if ((Date.now() - e.setAt) / 1000 > e.ttl) { store.delete(key); return null; }
  return e.value;
}

function cacheSet(key: string, value: unknown, ttl: number) {
  store.set(key, { value, setAt: Date.now(), ttl });
}

function cacheDelPattern(prefix: string): string[] {
  const deleted: string[] = [];
  for (const k of store.keys()) {
    if (k === prefix || k.startsWith(prefix + ":")) { store.delete(k); deleted.push(k); }
  }
  return deleted;
}

function storeSnapshot() {
  const snap: Record<string, { value: unknown; ttl: number; age: number }> = {};
  for (const [k, e] of store.entries()) {
    snap[k] = { value: e.value, ttl: e.ttl, age: Math.round((Date.now() - e.setAt) / 1000) };
  }
  return snap;
}

// ─── Routes ───────────────────────────────────────────────────────────────────

export async function GET(req: NextRequest) {
  const p = new URL(req.url).searchParams;
  const action = p.get("action");

  if (action === "log")   return NextResponse.json({ log: opLog, store: storeSnapshot() });
  if (action === "reset") { store.clear(); opLog.length = 0; return NextResponse.json({ ok: true }); }

  const keyType = p.get("key") ?? "";
  const id      = p.get("id")  ?? "user1";
  const id2     = p.get("id2") ?? "";

  if (!CACHE_KEY_PATTERNS[keyType]) return NextResponse.json({ error: "Unknown key" }, { status: 400 });

  const prefix   = CACHE_KEY_PATTERNS[keyType];
  const cacheKey = id2 ? `${prefix}:${id}:${id2}` : `${prefix}:${id}`;

  const cached = cacheGet(cacheKey);
  if (cached !== null) {
    addLog({ type: "hit", key: cacheKey, message: "Cache HIT — returned from Redis" });
    return NextResponse.json({ source: "cache", data: cached, key: cacheKey });
  }

  const dbData = DB[cacheKey] ?? null;
  addLog({ type: "miss", key: cacheKey, message: "Cache MISS — queried database" });

  if (dbData !== null) {
    cacheSet(cacheKey, dbData, TTL_MAP[keyType]);
    addLog({ type: "set", key: cacheKey, message: `Stored in cache (TTL: ${TTL_MAP[keyType]}s)` });
  }

  return NextResponse.json({ source: "db", data: dbData, key: cacheKey });
}

export async function DELETE(req: NextRequest) {
  const p = new URL(req.url).searchParams;
  const keyType = p.get("key") ?? "";
  const id      = p.get("id")  ?? "user1";

  if (!CACHE_KEY_PATTERNS[keyType]) return NextResponse.json({ error: "Unknown key" }, { status: 400 });

  const prefix  = CACHE_KEY_PATTERNS[keyType];
  const deleted = cacheDelPattern(`${prefix}:${id}`);
  addLog({ type: "del", key: `${prefix}:${id}:*`, message: `Deleted ${deleted.length} key(s) for ${keyType}` });

  const related = RELATED_KEYS[keyType] ?? [];
  const cascadeDeleted: string[] = [];
  for (const relKey of related) {
    const relPrefix = CACHE_KEY_PATTERNS[relKey];
    // Try scoped delete first (same id namespace). If nothing found, fall back to
    // prefix-only delete — handles cross-namespace relations (e.g. userId → clientId keys).
    let d = cacheDelPattern(`${relPrefix}:${id}`);
    if (d.length === 0) d = cacheDelPattern(relPrefix);
    cascadeDeleted.push(...d);
    addLog({ type: "cascade", key: `${relPrefix}:*`, message: `Cascade: invalidated ${d.length} key(s) for related "${relKey}"` });
  }

  return NextResponse.json({ deleted, cascadeDeleted, relatedKeys: related, store: storeSnapshot() });
}
