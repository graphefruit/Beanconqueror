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

/** A topic of a version's news: its bold heading and the points below it. */
export interface NewsTopic {
  /** HTML; undefined for points before the first heading. */
  readonly heading: string | undefined;
  readonly points: readonly string[];
}

/** The news of a version as topics; blank lines only part them. */
export function newsTopics(lines: readonly UpdateLine[]): NewsTopic[] {
  const topics: { heading: string | undefined; points: string[] }[] = [];
  for (const line of lines) {
    if (line.kind === 'heading') {
      topics.push({
        heading: line.html.replace(/^<b>([\s\S]*)<\/b>$/, '$1'),
        points: [],
      });
    } else if (line.kind === 'point') {
      const last = topics.at(-1);
      if (last) {
        last.points.push(line.html);
      } else {
        topics.push({ heading: undefined, points: [line.html] });
      }
    }
  }
  return topics;
}

/** A version as numbers; undefined for anything else ("TITLE", "web"). */
function versionParts(version: unknown): number[] | undefined {
  return typeof version === 'string' && /^\d+(\.\d+)*$/.test(version)
    ? version.split('.').map(Number)
    : undefined;
}

/** Compares part by part, so 8.10 comes after 8.9; a missing part is 0. */
export function compareVersions(a: string, b: string): number {
  const first = versionParts(a) ?? [];
  const second = versionParts(b) ?? [];
  for (let i = 0; i < Math.max(first.length, second.length); i++) {
    const difference = (first[i] ?? 0) - (second[i] ?? 0);
    if (difference !== 0) {
      return Math.sign(difference);
    }
  }
  return 0;
}

/** The versions among the keys of the news, the newest first. */
export function releasedVersions(keys: Iterable<string>): string[] {
  return [...new Set(keys)]
    .filter((key) => versionParts(key) !== undefined)
    .sort((a, b) => compareVersions(b, a));
}

/** "8.8" for 8.8.0, as people name a version; a hotfix keeps its number. */
export function shortVersion(version: string): string {
  return version.replace(/^(\d+\.\d+)\.0$/, '$1');
}

/** The versions with news up to the app's, the newest first. */
export function versionsUpTo(
  released: readonly string[],
  app: string,
): string[] {
  return versionParts(app) === undefined
    ? []
    : released.filter((version) => compareVersions(version, app) <= 0);
}

export interface WhatsNewStart {
  /** The versions with news, the newest first. */
  readonly released: readonly string[];
  readonly app: string;
  /** `user.whats_new_seen`. */
  readonly stored: string;
  /** The update screens seen before it was stored (VERSION entry). */
  readonly displayed: readonly unknown[] | undefined;
  /** The welcome was shown at this start. */
  readonly newInstall: boolean;
}

export interface WhatsNewPlan {
  /** The versions to show, the newest first. */
  readonly show: string[];
  /** The version seen last; undefined when none ever was. */
  readonly after: string | undefined;
  /** What to store as seen once shown; undefined: nothing to write. */
  readonly store: string | undefined;
}

/**
 * What "What's new" shows at a start: every version since the one seen last,
 * up to the app. Without a stored one the highest update screen seen before
 * stands for it. A new installation counts its own version as seen.
 */
export function whatsNewAtStart(start: WhatsNewStart): WhatsNewPlan {
  const before = releasedVersions(
    (start.displayed ?? []).filter((v): v is string => typeof v === 'string'),
  )[0];
  const stored =
    versionParts(start.stored) === undefined ? before : start.stored;
  const after = start.newInstall ? start.app : stored;
  const show = versionsUpTo(start.released, start.app).filter(
    (version) => after === undefined || compareVersions(version, after) > 0,
  );
  const later =
    versionParts(start.app) !== undefined &&
    (stored === undefined || compareVersions(start.app, stored) > 0);
  return {
    show,
    after,
    store:
      later && (start.newInstall || show.length > 0) ? start.app : undefined,
  };
}
