/** A translation by key and parameters, as rules take it from the page. */
export type Translate = (
  key: string,
  params?: Record<string, unknown>,
) => string;
