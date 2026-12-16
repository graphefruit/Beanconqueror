/** The technical cause of an error as text, e.g. "TypeError: x is null". */
export function describeError(_error: unknown): string {
  if (_error instanceof Error) {
    return _error.toString();
  }
  if (typeof _error === 'string') {
    return _error;
  }
  try {
    return JSON.stringify(_error) ?? typeof _error;
  } catch {
    // A structure that refers to itself.
    return typeof _error;
  }
}
