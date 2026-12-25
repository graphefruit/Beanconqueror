function digitsIn(text: string): number {
  return text.replace(/\D/g, '').length;
}

/**
 * Where the caret goes in a time whose colons its form has set anew, "245" as "2:45": between
 * the same digits as in what was typed, but for those that found no room any more. It stands
 * before a colon, or the next digit to be deleted would be none.
 */
export function formattedCaret(
  typed: string,
  caret: number,
  formatted: string,
): number {
  if (formatted === typed) {
    return caret;
  }
  const lost = digitsIn(typed) - digitsIn(formatted);
  let behind = digitsIn(typed.slice(caret)) - lost;
  let at = formatted.length;
  while (behind > 0 && at > 0) {
    at--;
    behind -= digitsIn(formatted[at]);
  }
  return formatted[at - 1] === ':' ? at - 1 : at;
}
