import Image from "next/image";
import CodeBlock from "./CodeBlock";

function Code({ children }: { children: string }) {
  return (
    <code className="font-mono text-[11px] bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 px-1.5 py-0.5 rounded-[4px]">
      {children}
    </code>
  );
}

export default async function BlogContent() {
  return (
    <>
      {/* Header */}
      <header className="mb-14">
        <p className="text-[11px] font-mono text-neutral-400 mb-3 tracking-widest uppercase">
          Infrastructure · Redis · Cache Invalidation
        </p>
        <h1 className="text-[28px] font-semibold tracking-tight text-neutral-950 dark:text-neutral-50 leading-tight mb-5">
          Relational Cache Invalidation
        </h1>
        <p className="text-sm leading-7 text-neutral-500 dark:text-neutral-400">
          When you delete a cache entry, what happens to everything that depends on it?
          This is the pattern we use to keep Redis consistent across related data -
          a declarative relation map, typed cache manager, and automatic cascade invalidation.
        </p>
      </header>

      {/* OG image preview */}
      <div className="mb-12 rounded-[10px] overflow-hidden border border-neutral-200 dark:border-neutral-800">
        <Image
          src="/og.png"
          alt="Relational Cache Invalidation - relation map preview"
          width={1200}
          height={630}
          className="w-full h-auto"
          unoptimized
        />
      </div>

      <hr className="border-neutral-200 dark:border-neutral-800 mb-12" />

      {/* 1. Problem */}
      <section className="mb-12">
        <h2 className="text-sm font-semibold text-neutral-800 dark:text-neutral-200 mb-4 tracking-tight">
          The problem with naive caching
        </h2>
        <p className="text-sm leading-7 text-neutral-500 dark:text-neutral-400 mb-4">
          Most caching is straightforward: store a value, return it next time, expire after N seconds.
          The problem arises when data is relational. <Code>orgMembers:org1</Code> and <Code>userOrg:user1</Code> describe
          the same membership from different angles - if you add a member and only delete one key, the other
          silently returns stale data. No errors. Just wrong answers.
        </p>
        <CodeBlock lang="typescript">{`// ❌ Naive: only deletes one cache key
await redis.del("orgMembers:org1")

// userOrg:user1 is still cached with the old member list!
// Next request returns stale data with no indication of staleness.`}</CodeBlock>
      </section>

      {/* 2. Relation map */}
      <section className="mb-12">
        <h2 className="text-sm font-semibold text-neutral-800 dark:text-neutral-200 mb-4 tracking-tight">
          Declaring relations up front
        </h2>
        <p className="text-sm leading-7 text-neutral-500 dark:text-neutral-400 mb-4">
          The fix is to declare which cache keys are related to each other in a single config file.
          When any key is invalidated, the system automatically cascades to its related keys.
          The relation is bidirectional - invalidating either side cascades to the other.
        </p>
        <CodeBlock lang="typescript">{`// config.ts - single source of truth for relations
export const RELATED_KEYS = {
  "user-org":           ["org-members"],
  "org-members":        ["user-org", "org-ordering"],
  "org-ordering":       ["org-members"],
  "rls-client-access":  ["rls-account-access"],
  "rls-account-access": ["rls-client-access"],
  "client-feed-list":   [],
} as const;`}</CodeBlock>
      </section>

      {/* 3. Cache manager */}
      <section className="mb-12">
        <h2 className="text-sm font-semibold text-neutral-800 dark:text-neutral-200 mb-4 tracking-tight">
          A type-safe cache manager
        </h2>
        <p className="text-sm leading-7 text-neutral-500 dark:text-neutral-400 mb-4">
          The relation map is wrapped in a typed manager. TypeScript generics infer the correct
          argument types for each key - you can&apos;t call <Code>cacheManager.get(&quot;org-members&quot;)</Code> without
          passing an <Code>orgId</Code>. The compiler catches mismatches at build time.
        </p>
        <CodeBlock lang="typescript">{`const cacheManager = {
  get: async <K extends keyof typeof relation>(key: K, ...args: GetFunctionParams<K>) =>
    relation[key].get(...args),

  set: async <K extends keyof typeof relation>(key: K, ...args: SetFunctionParams<K>) =>
    relation[key].set(...args),

  del: async <K extends keyof typeof relation>(key: K, id: string) => {
    await relation[key].del(id);
    // Automatically cascade to related keys using Redis SCAN + UNLINK
    await deleteRelatedKeys(relation[key].relatedKeys, id);
  },
};`}</CodeBlock>
      </section>

      {/* 4. Key naming */}
      <section className="mb-12">
        <h2 className="text-sm font-semibold text-neutral-800 dark:text-neutral-200 mb-4 tracking-tight">
          Key naming and cascade deletion
        </h2>
        <p className="text-sm leading-7 text-neutral-500 dark:text-neutral-400 mb-4">
          Keys follow the pattern <Code>prefix:id</Code> or <Code>prefix:userId:resourceId</Code>.
          The prefix acts as a namespace. Cascade deletion uses Redis <Code>SCAN</Code> with
          the pattern <Code>prefix:userId:*</Code> to find all relevant keys, then <Code>UNLINK</Code> (async delete)
          to avoid blocking the Redis event loop during memory reclamation.
        </p>
        <CodeBlock lang="typescript">{`// Cascade deletion via SCAN
async function deleteRelatedKeys(relatedKeys: string[], userId: string) {
  for (const relKey of relatedKeys) {
    const prefix = CACHE_KEY_PATTERNS[relKey];
    let cursor = "0";
    do {
      const [next, keys] = await redis.scan(
        cursor, "MATCH", \`\${prefix}:\${userId}:*\`, "COUNT", 100
      );
      if (keys.length > 0) await redis.unlink(...keys); // non-blocking
      cursor = next;
    } while (cursor !== "0");
  }
}`}</CodeBlock>
      </section>

      {/* 5. API route usage */}
      <section className="mb-12">
        <h2 className="text-sm font-semibold text-neutral-800 dark:text-neutral-200 mb-4 tracking-tight">
          Usage in API routes
        </h2>
        <p className="text-sm leading-7 text-neutral-500 dark:text-neutral-400 mb-4">
          Every API route follows three steps: check cache → fall back to DB → write to cache.
          On mutation, a single <Code>cacheManager.del()</Code> call handles cascading automatically.
        </p>
        <CodeBlock lang="typescript">{`// GET /api/org/members
const cached = await cacheManager.get("org-members", org.id);
if (cached) return json({ data: cached });

const members = await prisma.orgMembers.findMany({ where: { org_id: org.id } });
await cacheManager.set("org-members", members, org.id);
return json({ data: members });

// POST /api/org/members/add - invalidating org-members also cascades
// to user-org and org-ordering automatically
await cacheManager.del("org-members", org.id);`}</CodeBlock>
      </section>

      <hr className="border-neutral-200 dark:border-neutral-800 mb-12" />
    </>
  );
}
