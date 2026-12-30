import { addIcons } from 'ionicons';
import { shareOutline } from 'ionicons/icons';

/**
 * The one symbol of "Share" in the redesign: an arrow up out of a tray, in a
 * head as in a sheet of actions.
 */
export const SHARE_ICON = 'share-outline';

/** Registers `SHARE_ICON` for the `ion-icon`s of a component. */
export function addShareIcon(): void {
  addIcons({ [SHARE_ICON]: shareOutline });
}
