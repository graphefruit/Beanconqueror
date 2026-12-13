/** Without accents; "ä" also as "ae", so "mahlkoenig" finds Mahlkönig. */
function foldings(text: string): string[] {
  const lower = text.toLowerCase();
  const spelled = lower
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss');
  return [...new Set([lower, spelled])].map((variant) =>
    variant.normalize('NFD').replace(/\p{Diacritic}/gu, ''),
  );
}

function startsAWord(name: string, wanted: string): boolean {
  let at = name.indexOf(wanted);
  while (at >= 0) {
    if (at === 0 || /[\s\-(]/.test(name[at - 1])) {
      return true;
    }
    at = name.indexOf(wanted, at + 1);
  }
  return false;
}

/**
 * Whether a word of `name` starts with `query`, ignoring case and accents
 * ("mahlkoenig" finds Mahlkönig); an empty query matches every name.
 */
export function nameMatches(name: string, query: string): boolean {
  const wanted = foldings(query.trim())[0];
  return (
    wanted === '' ||
    foldings(name).some((variant) => startsAWord(variant, wanted))
  );
}
