/** Only same-site relative paths are accepted as post-auth destinations (no open redirects). */
export function safeNext(next: string | null | undefined, fallback = "/"): string {
  if (!next) return fallback;
  if (!/^\/(?!\/)[\w\-./?=&%]*$/.test(next) || next.includes("\\") || next.includes("//")) return fallback;
  return next;
}
