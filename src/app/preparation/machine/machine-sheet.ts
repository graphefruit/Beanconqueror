import { Type } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { openSheet } from '../../../components/ui/sheet/open-sheet';

/** Role a sheet of the machine page closes with when its answer was chosen. */
export const SHEET_DONE = 'done';

/**
 * Opens a sheet of the machine page: as high as its content on a phone, a
 * centred dialog on a tablet. Its dialog name is `label`, as the title in its
 * head is a heading. Resolves the answer, or undefined when it was closed.
 */
export async function openMachineSheet<T>(
  modalController: ModalController,
  tablet: boolean,
  component: Type<unknown>,
  componentProps: Record<string, unknown>,
  label: string,
): Promise<T | undefined> {
  const { data, role } = await openSheet<T>(modalController, {
    component,
    props: componentProps,
    tablet,
    label,
  });
  return role === SHEET_DONE ? data : undefined;
}

/** Closes the sheet `modal` with an answer, or without one. */
export async function closeMachineSheet(
  modal: Pick<HTMLIonModalElement, 'dismiss'> | null,
  answer?: unknown,
): Promise<void> {
  await modal?.dismiss(answer, answer === undefined ? 'cancel' : SHEET_DONE);
}
