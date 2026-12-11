/**
 * Parses a manat amount typed by a person ("150", "150,5", "1 250.75") into integer qəpik
 * WITHOUT floating-point arithmetic. Returns null for anything that is not a valid amount.
 */
export function parseMinor(input: string): number | null {
  const s = input.replace(/[\s ₼]/g, "").replace(/^(\d{1,3}(?:\.\d{3})+),(\d{1,2})$/, (_, a: string, b: string) => `${a.replace(/\./g, "")}.${b}`).replace(",", ".");
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const whole = Number(m[1]);
  const frac = m[2] ? Number(m[2].padEnd(2, "0")) : 0;
  const minor = whole * 100 + frac;
  return Number.isSafeInteger(minor) ? minor : null;
}
