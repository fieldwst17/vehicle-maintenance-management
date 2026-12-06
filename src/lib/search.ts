// List-page URL params: the search box (SearchInput) writes ?q=, filter dropdowns (FilterSelect) write their own param.
// Pages read them with getSearchQuery / getParam / getEnumParam.

/** URL parameter the search box writes and the pages read */
export const SEARCH_PARAM = "q";

/** Longer input is cut off, so a pasted paragraph doesn't become a huge query */
const MAX_LENGTH = 100;

/** The search text from a page's searchParams: trimmed, "" when absent */
export function getSearchQuery(sp: SearchParams): string {
  const value = sp[SEARCH_PARAM];
  return typeof value === "string" ? value.trim().slice(0, MAX_LENGTH) : "";
}

type SearchParams = Record<string, string | string[] | undefined>;

/** A filter value from the URL, "" when absent */
export function getParam(sp: SearchParams, key: string): string {
  const value = sp[key];
  return typeof value === "string" ? value : "";
}

/** A filter value that must be one of the map's keys (e.g. an enum's label map); undefined when absent or unknown */
export function getEnumParam<T extends string>(sp: SearchParams, key: string, allowed: Record<T, unknown>): T | undefined {
  const value = getParam(sp, key);
  return Object.hasOwn(allowed, value) ? (value as T) : undefined;
}

/** Prisma filter for "field contains the text, any case": { name: contains(q) } */
export const contains = (q: string) => ({ contains: q, mode: "insensitive" as const });

/** Same match in memory, for lists already loaded whole (computed status, report rows) */
export function matchesSearch(q: string, ...values: (string | null | undefined)[]): boolean {
  if (!q) return true;
  const needle = q.toLocaleLowerCase("th");
  return values.some((v) => v?.toLocaleLowerCase("th").includes(needle));
}
