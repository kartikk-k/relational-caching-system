// Shared source of truth — imported by the page, graph dialog, and API route.

export const CACHE_KEYS = [
  { key: "user-org",           label: "User → Org",        id: "user1",  id2: "",        pattern: "userOrg:user1",               description: "Which org a user belongs to",        ttl: "24h" },
  { key: "org-members",        label: "Org Members",        id: "org1",   id2: "",        pattern: "orgMembers:org1",              description: "All members of an org",              ttl: "24h" },
  { key: "org-ordering",       label: "Org Ordering",       id: "org1",   id2: "",        pattern: "orgOrdering:org1",             description: "Client order within the org",        ttl: "24h" },
  { key: "rls-client-access",  label: "RLS Client Access",  id: "user1",  id2: "client1", pattern: "rlsClientAccess:user1:client1", description: "Can this user access the client?",   ttl: "24h" },
  { key: "rls-account-access", label: "RLS Account Access", id: "user1",  id2: "acct1",   pattern: "rlsAccountAccess:user1:acct1",  description: "Can this user access the account?",  ttl: "24h" },
  { key: "client-feed-list",   label: "Client Feed List",   id: "client1",id2: "",        pattern: "clientFeedList:client1",       description: "Feed accounts for a client",         ttl: "1h"  },
] as const;

export type CacheKeyType = (typeof CACHE_KEYS)[number]["key"];

/** Maps relation key → Redis key prefix */
export const CACHE_KEY_PATTERNS: Record<string, string> = {
  "user-org":           "userOrg",
  "org-members":        "orgMembers",
  "org-ordering":       "orgOrdering",
  "rls-client-access":  "rlsClientAccess",
  "rls-account-access": "rlsAccountAccess",
  "client-feed-list":   "clientFeedList",
};

/** Cascade map — when a key is invalidated, these related keys are also invalidated */
export const RELATED_KEYS: Record<string, string[]> = {
  "user-org":           ["org-members", "org-ordering", "rls-client-access", "rls-account-access", "client-feed-list"],
  "org-members":        ["user-org", "org-ordering"],
  "org-ordering":       ["org-members"],
  "rls-client-access":  ["rls-account-access", "user-org", "org-ordering"],
  "rls-account-access": ["rls-client-access"],
  "client-feed-list":   [],
};

/** TTLs in seconds */
export const TTL_MAP: Record<string, number> = {
  "user-org":           86400,
  "org-members":        86400,
  "org-ordering":       86400,
  "rls-client-access":  86400,
  "rls-account-access": 86400,
  "client-feed-list":   3600,
};
