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

/**
 * The file as the base branch has it, or null when it does not exist there
 * yet. Throws when the base branch itself is missing: a ratchet without a base
 * would pass anything.
 */
export function readBaseFile(file) {
  try {
    git('rev-parse', '--verify', '--quiet', `${BASE_REF}^{commit}`);
  } catch {
    throw new Error(
      `${BASE_REF} is not available. Fetch it first: git fetch origin feature/relaunch`,
    );
  }
  try {
    return git('show', `${BASE_REF}:${file}`);
  } catch {
    return null;
  }
}
