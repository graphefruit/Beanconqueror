/** The characters as one sees them: an emoji of several code points is one. */
export function graphemes(text: string): string[] {
  return [...new Intl.Segmenter().segment(text)].map(({ segment }) => segment);
}
