/**
 * Joins the pieces of a line of a form ("Kenia · Kiambu · SL28"): a line
 * that wraps breaks before a dot, so the dot starts the next line with its
 * piece and never hangs at the end of one.
 */
export function joinPieces(pieces: readonly string[]): string {
  return pieces.join(' · ');
}
