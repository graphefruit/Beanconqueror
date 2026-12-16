export type UpdatePlatform = 'android' | 'ios' | 'other';

/** One line of the news of a version: a point, a bold heading or a blank line. */
export interface UpdateLine {
  readonly html: string;
  readonly kind: 'point' | 'heading' | 'blank';
}

const PLATFORM_PREFIXES: readonly [string, UpdatePlatform][] = [
  ['[ANDROID]', 'android'],
  ['[IOS]', 'ios'],
];

/**
 * The lines of a version's news shown on this platform. A line marked
 * [ANDROID] or [IOS] is only for that platform and shown without its mark.
 */
export function updateLines(
  descriptions: unknown,
  platform: UpdatePlatform,
): UpdateLine[] {
  if (!Array.isArray(descriptions)) {
    return [];
  }
  const lines: UpdateLine[] = [];
  for (const description of descriptions) {
    if (typeof description !== 'string') {
      continue;
    }
    if (description === '') {
      lines.push({ html: '', kind: 'blank' });
      continue;
    }
    const prefix = PLATFORM_PREFIXES.find(([mark]) =>
      description.startsWith(mark),
    );
    if (prefix && prefix[1] !== platform) {
      continue;
    }
    lines.push({
      html: prefix ? description.replace(prefix[0], '') : description,
      kind: description.startsWith('<b>') ? 'heading' : 'point',
    });
  }
  return lines;
}
