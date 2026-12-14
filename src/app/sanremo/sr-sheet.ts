import { Type } from '@angular/core';

import { ModalController } from '@ionic/angular';

import {
  closeSheet,
  openSheet,
  SheetResult,
} from '../../components/ui/sheet/open-sheet';

/** The role a sheet closes with when its main button was used. */
export const SR_APPLY = 'apply';
/** The role of "Delete" in a sheet that edits a part. */
export const SR_DELETE = 'delete';

/**
 * Opens a sheet of the profile screens: as high as its content on a phone,
 * a centred dialog on a tablet, named by its title. The element marked
 * `data-sr-focus` takes the focus once it is shown.
 */
export function openSrSheet<T>(
  modalController: ModalController,
  tablet: boolean,
  component: Type<unknown>,
  props: Record<string, unknown>,
  name: string,
  options: { canDismiss?: () => Promise<boolean> } = {},
): Promise<SheetResult<T>> {
  return openSheet<T>(modalController, {
    component,
    props,
    tablet,
    label: name,
    canDismiss: options.canDismiss,
    focus: true,
  });
}

/** Closes the sheet the element sits in. */
export function closeSrSheet(
  from: EventTarget | null,
  data?: unknown,
  role = 'cancel',
): Promise<void> {
  return closeSheet(from, data, role);
}
