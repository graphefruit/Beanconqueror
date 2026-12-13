import { DeleteChoice, UndoableDeletion } from '../../stores/delete-flow';
import { EquipmentRef } from '../../stores/equipment-action-runner';

/** The actions every equipment menu carries out the same way. */
export type CommonRole = 'SHOW_BREWS' | 'ARCHIVE' | 'UNARCHIVE' | 'DELETE';

/** What the common actions need of the runner of the kind of entry. */
export interface CommonActionRunner {
  archive(entry: EquipmentRef): Promise<boolean>;
  unarchive(entry: EquipmentRef): Promise<boolean>;
  delete(
    entry: EquipmentRef,
    ask: (brews: number) => Promise<DeleteChoice>,
    hidden: () => void,
  ): Promise<UndoableDeletion | undefined>;
}

/** The steps a menu adds to the common actions. */
export interface CommonActionSteps {
  readonly showBrews: () => Promise<void>;
  /** The sheet before deleting an entry with brews. */
  readonly askDelete: (brews: number) => Promise<DeleteChoice>;
  /** Called once the entry has left the list it was in. */
  readonly gone: () => void;
}

/**
 * Carries out `role` when it is one of the common actions; resolves whether
 * it was, so the menu goes on with its own roles otherwise.
 */
export async function runCommonAction(
  runner: CommonActionRunner,
  ref: EquipmentRef,
  role: string | undefined,
  steps: CommonActionSteps,
): Promise<boolean> {
  switch (role as CommonRole | undefined) {
    case 'SHOW_BREWS':
      await steps.showBrews();
      return true;
    case 'ARCHIVE':
      if (await runner.archive(ref)) {
        steps.gone();
      }
      return true;
    case 'UNARCHIVE':
      if (await runner.unarchive(ref)) {
        steps.gone();
      }
      return true;
    case 'DELETE': {
      // The card is hidden as soon as Undo is offered, and the focus moves
      // on then, not once the deletion is done.
      const result = await runner.delete(ref, steps.askDelete, steps.gone);
      if (result === 'archived') {
        steps.gone();
      }
      return true;
    }
    default:
      return false;
  }
}
