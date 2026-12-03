// The ratchets compare a file with its version on the base branch, so that a
// work branch cannot raise a frozen number.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const REPOSITORY = fileURLToPath(new URL('..', import.meta.url));
export const BASE_REF = process.env.RATCHET_BASE ?? 'origin/feature/relaunch';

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
      `No common commit with ${BASE_REF}. Fetch it with its history first: git fetch origin feature/relaunch`,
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
