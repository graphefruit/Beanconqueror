/**
 * The paragraphs of a translated text that separates them with `<br>` in
 * any spelling ("<br/>", "< br/>"), so it shows without HTML and every
 * language keeps its translation. Runs of breaks and empty parts give no
 * empty paragraph.
 */
export function textParagraphs(text: string): string[] {
  return text
    .split(/(?:<\s*br\s*\/?\s*>\s*)+/i)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== '');
}
