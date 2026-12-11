/** TS twin of SQL public.az_fold(): diacritic-insensitive Azerbaijani matching. Keep vectors in sync. */
const from = "ƏəIıİÖöÜüŞşÇçĞğ";
const to = "EeiiiOoUuSsCcGg";
export function az_fold(input: string) {
  let out = "";
  for (const ch of input) {
    const i = from.indexOf(ch);
    out += i >= 0 ? to[i] : ch;
  }
  return out.toLowerCase();
}

/**
 * Deterministic Azerbaijani alphabetical comparison (a b c ç d e ə f g ğ h x ı i j k q l m n o ö p r s ş t u ü v y z).
 * Used instead of `localeCompare("az")`, whose ICU data differs between Node and browsers and causes hydration mismatches.
 */
const AZ_ALPHABET = "abcçdeəfgğhxıijkqlmnoöprsştuüvyz";
const azRank = new Map([...AZ_ALPHABET].map((ch, i) => [ch, i]));
function azLower(s: string) {
  return s.replace(/I/g, "ı").replace(/İ/g, "i").toLowerCase();
}
export function azCompare(a: string, b: string) {
  const x = azLower(a);
  const y = azLower(b);
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) {
    const ca = x[i]!;
    const cb = y[i]!;
    if (ca === cb) continue;
    const ra = azRank.get(ca);
    const rb = azRank.get(cb);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return 1; // letters after digits/spaces/punctuation
    if (rb !== undefined) return -1;
    return ca < cb ? -1 : 1;
  }
  return x.length - y.length;
}
