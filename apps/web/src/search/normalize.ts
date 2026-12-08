const SPECIAL: Record<string, string> = {
  ß: 'ss',
  ø: 'o',
  æ: 'ae',
  œ: 'oe',
  đ: 'd',
  ł: 'l',
  þ: 'th',
};

/**
 * Locale-independent search key: "İSTANBUL", "Istanbul", "ıstanbul" → "istanbul"; "Gökçen" → "gokcen".
 * Turkish I/İ/ı are folded before lowercasing so no locale's casing rules leak in.
 */
export function normalize(s: string): string {
  return s
    .replace(/[İIı]/g, 'i')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[ßøæœđłþ]/g, (c) => SPECIAL[c] ?? c)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}
