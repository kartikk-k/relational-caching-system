# Relational Cache Invalidation

> Infrastructure · Redis · Cache Invalidation

When you delete a cache entry, what happens to everything that depends on it? This is the pattern we use to keep Redis consistent across related data - a declarative relation map, typed cache manager, and automatic cascade invalidation.

---

## The problem with naive caching

Most caching is straightforward: store a value, return it next time, expire after N seconds. The problem arises when data is relational. `orgMembers:org1` and `userOrg:user1` describe the same membership from different angles - if you add a member and only delete one key, the other silently returns stale data. No errors. Just wrong answers.

```typescript
// ❌ Naive: only deletes one cache key
await redis.del("orgMembers:org1")

// userOrg:user1 is still cached with the old member list!
// Next request returns stale data with no indication of staleness.
```

---

## Declaring relations up front

The fix is to declare which cache keys are related to each other in a single config file. When any key is invalidated, the system automatically cascades to its related keys. The relation is bidirectional - invalidating either side cascades to the other.

```typescript
// config.ts - single source of truth for relations
export const RELATED_KEYS = {
  "user-org":           ["org-members", "org-ordering", "rls-client-access", "rls-account-access", "client-feed-list"],
  "org-members":        ["user-org", "org-ordering"],
  "org-ordering":       ["org-members"],
  "rls-client-access":  ["rls-account-access", "user-org", "org-ordering"],
  "rls-account-access": ["rls-client-access"],
  "client-feed-list":   [],
} as const;
```

---

## A type-safe cache manager

The relation map is wrapped in a typed manager. TypeScript generics infer the correct argument types for each key - you can't call `cacheManager.get("org-members")` without passing an `orgId`. The compiler catches mismatches at build time.

```typescript
const cacheManager = {
  get: async <K extends keyof typeof relation>(key: K, ...args: GetFunctionParams<K>) =>
    relation[key].get(...args),

  set: async <K extends keyof typeof relation>(key: K, ...args: SetFunctionParams<K>) =>
    relation[key].set(...args),

  del: async <K extends keyof typeof relation>(key: K, id: string) => {
    await relation[key].del(id);
    // Automatically cascade to related keys using Redis SCAN + UNLINK
    await deleteRelatedKeys(relation[key].relatedKeys, id);
  },
};
```

---

## Key naming and cascade deletion

Keys follow the pattern `prefix:id` or `prefix:userId:resourceId`. The prefix acts as a namespace. Cascade deletion uses Redis `SCAN` with the pattern `prefix:userId:*` to find all relevant keys, then `UNLINK` (async delete) to avoid blocking the Redis event loop during memory reclamation.

```typescript
// Cascade deletion via SCAN
async function deleteRelatedKeys(relatedKeys: string[], userId: string) {
  for (const relKey of relatedKeys) {
    const prefix = CACHE_KEY_PATTERNS[relKey];
    let cursor = "0";
    do {
      const [next, keys] = await redis.scan(
        cursor, "MATCH", `${prefix}:${userId}:*`, "COUNT", 100
      );
      if (keys.length > 0) await redis.unlink(...keys); // non-blocking
      cursor = next;
    } while (cursor !== "0");
  }
}
```

---

## Usage in API routes

Every API route follows three steps: check cache → fall back to DB → write to cache. On mutation, a single `cacheManager.del()` call handles cascading automatically.

```typescript
// GET /api/org/members
const cached = await cacheManager.get("org-members", org.id);
if (cached) return json({ data: cached });

const members = await prisma.orgMembers.findMany({ where: { org_id: org.id } });
await cacheManager.set("org-members", members, org.id);
return json({ data: members });

// POST /api/org/members/add - invalidating org-members also cascades
// to user-org and org-ordering automatically
await cacheManager.del("org-members", org.id);
```

---

## Design tradeoffs

**SCAN vs. a stored key set.** Tracking all keys in a Redis Set adds write overhead and the set itself can become stale. SCAN with a prefix pattern is slower for large datasets but simpler and self-healing.

**UNLINK vs. DEL.** UNLINK is non-blocking - it removes the key from the keyspace immediately but frees memory asynchronously. DEL blocks while freeing memory, which matters under load.

**TTLs as a safety net.** Even with cascade invalidation, TTLs are essential. They handle orphaned keys, missed invalidations, and edge cases in the mutation path. Treat them as a fallback, not the primary mechanism.

**What this doesn't handle.** Cross-user invalidation (Alice's action busting Bob's cache), distributed race conditions between cache read and DB write, and write-through caching require additional patterns.

---

## Running the demo

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The live demo is wired to a Next.js API route using an in-memory `Map` that simulates Redis. Hit **GET** on any key to populate the cache; hit **DEL** to invalidate and watch the cascade propagate to related keys in real time.

In production, replace the in-memory store with `ioredis` and the `SCAN`/`UNLINK` implementation above.

---

## Project structure

```
src/
  app/
    page.tsx              # Thin server component - composes BlogContent + Demo
    BlogContent.tsx       # Static blog sections (server component, shiki-highlighted)
    Demo.tsx              # Interactive cache demo (client component)
    GraphDialog.tsx       # SVG relation graph with GET/DEL actions per node
    CodeBlock.tsx         # Async shiki syntax highlighter (server component)
    opengraph-image.tsx   # OG image with radial cache relation graph
    api/cache/route.ts    # In-memory cache API (simulates Redis)
  lib/
    constants.ts          # Single source of truth: CACHE_KEYS, RELATED_KEYS, TTL_MAP
```
