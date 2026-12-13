// The ratchets compare a file with its version on the base branch, so that a
// work branch cannot raise a frozen number.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const REPOSITORY = fileURLToPath(new URL('..', import.meta.url));
export const BASE_REF = process.env.RATCHET_BASE ?? 'origin/feature/redesign';

function git(...args) {
  return execFileSync('git', args, {
    cwd: REPOSITORY,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

let forkPoint;

/**
 * The commit where this branch left the base branch. Comparing with it, not
 * with the tip, keeps a branch that is behind from failing on numbers that
 * fell on the base meanwhile, and from loading a newer base configuration.
 * Throws when the base branch or the history is missing: a ratchet without a
 * base would pass anything.
 */
export function baseCommit() {
  try {
    forkPoint ??= git('merge-base', 'HEAD', BASE_REF).trim();
  } catch {
    throw new Error(
      `No common commit with ${BASE_REF}. Fetch it with its history first: git fetch origin feature/redesign`,
    );
  }
  return forkPoint;
}

/** Names the base in messages. */
export function baseLabel() {
  return `${BASE_REF} at ${baseCommit().slice(0, 9)}`;
}

/** The file at the base commit, or null when it did not exist there yet. */
export function readBaseFile(file) {
  const commit = baseCommit();
  try {
    return git('show', `${commit}:${file}`);
  } catch {
    return null;
  }
}

/**
 * Problems when frozen counts differ from their baseline file or the baseline
 * rose above the base branch. A count may only fall, and a fall is recorded.
 */
export function compareCounts(current, baseline, base, { file, advice }) {
  const problems = [];
  for (const [key, value] of Object.entries(current)) {
    if (!(key in baseline)) {
      problems.push(`${key} is missing in ${file}: set it to ${value}.`);
    } else if (value > baseline[key]) {
      problems.push(`${key} rose from ${baseline[key]} to ${value}. ${advice}`);
    } else if (value < baseline[key]) {
      problems.push(
        `${key} fell from ${baseline[key]} to ${value}: set it to ${value} in ${file}.`,
      );
    }
    if (base && baseline[key] > base[key]) {
      problems.push(
        `${file} raises ${key} from ${base[key]} (${baseLabel()}) to ${baseline[key]}.`,
      );
    }
  }
  return problems;
}
