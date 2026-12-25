/**
 * The modal that Ionic shows next. The first one in the document can be of another spec that did
 * not clear it away.
 */
export function nextModal(): Promise<HTMLIonModalElement> {
  return new Promise((resolve) =>
    document.addEventListener(
      'ionModalDidPresent',
      ({ target }) => resolve(target as HTMLIonModalElement),
      { once: true },
    ),
  );
}
