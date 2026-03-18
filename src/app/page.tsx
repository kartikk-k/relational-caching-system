import type { Metadata } from "next";
import BlogContent from "./BlogContent";
import Demo from "./Demo";

export const metadata: Metadata = {
  title: "Relational Cache Invalidation",
  description:
    "A declarative relation map, typed cache manager, and automatic cascade invalidation to keep Redis consistent across related data.",
  openGraph: {
    title: "Relational Cache Invalidation",
    description:
      "Declarative · Typed · Cascade - keep Redis consistent across related data.",
    images: [{ url: "/og.png", width: 1200, height: 630 }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Relational Cache Invalidation",
    description:
      "Declarative · Typed · Cascade - keep Redis consistent across related data.",
    images: ["/opengraph-image"],
  },
};

export default function Home() {
  return (
    <div className="min-h-screen bg-white dark:bg-neutral-950">
      <div className="max-w-2xl mx-auto px-6 py-16">
        <BlogContent />
        <Demo />

        {/* Design tradeoffs */}
        <section className="mb-12">
          <h2 className="text-sm font-semibold text-neutral-800 dark:text-neutral-200 mb-4 tracking-tight">
            Design tradeoffs
          </h2>
          <div className="space-y-4 text-sm leading-7 text-neutral-500 dark:text-neutral-400">
            <p>
              <span className="font-medium text-neutral-700 dark:text-neutral-300">SCAN vs. a stored key set.</span>{" "}
              Tracking all keys in a Redis Set adds write overhead and the set itself can become stale.
              SCAN with a prefix pattern is slower for large datasets but simpler and self-healing.
            </p>
            <p>
              <span className="font-medium text-neutral-700 dark:text-neutral-300">UNLINK vs. DEL.</span>{" "}
              UNLINK is non-blocking - it removes the key from the keyspace immediately but frees memory
              asynchronously. DEL blocks while freeing memory, which matters under load.
            </p>
            <p>
              <span className="font-medium text-neutral-700 dark:text-neutral-300">TTLs as a safety net.</span>{" "}
              Even with cascade invalidation, TTLs are essential. They handle orphaned keys, missed invalidations,
              and edge cases in the mutation path. Treat them as a fallback, not the primary mechanism.
            </p>
            <p>
              <span className="font-medium text-neutral-700 dark:text-neutral-300">What this doesn&apos;t handle.</span>{" "}
              Cross-user invalidation (Alice&apos;s action busting Bob&apos;s cache), distributed race conditions between
              cache read and DB write, and write-through caching require additional patterns.
            </p>
          </div>
        </section>

        {/* Footer */}
        <footer className="pt-6 border-t border-neutral-200 dark:border-neutral-800">
          <p className="text-[11px] font-mono text-neutral-400">
            Demo uses Next.js API routes with an in-memory Map instead of Redis.
            In production, replace with ioredis and the SCAN/UNLINK implementation above.
          </p>
        </footer>
      </div>
    </div>
  );
}
