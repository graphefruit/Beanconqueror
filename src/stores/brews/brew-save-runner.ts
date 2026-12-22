import type { Brew } from '../../classes/brew/brew';
import type { UILog } from '../../services/uiLog';

/** A brew that a form has stored. */
export interface SavedBrew {
  readonly brew: Brew;
  /** The brew had a graph, and it could not be kept with the brew. */
  readonly flowProfileLost: boolean;
}

/**
 * Runs a step that follows a stored brew. One that fails is only logged: the
 * brew is saved, so the other steps run and the form closes all the same. A
 * step nobody should wait for, such as an upload, is not awaited.
 */
export async function afterSaving(
  log: Pick<UILog, 'error'>,
  step: string,
  run: () => unknown,
): Promise<void> {
  try {
    await run();
  } catch (error) {
    log.error(`Brew saved, but ${step} failed`, error);
  }
}
