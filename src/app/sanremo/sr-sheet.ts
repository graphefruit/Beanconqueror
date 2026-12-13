import { Type } from '@angular/core';

import { ModalController } from '@ionic/angular';

/** The role a sheet closes with when its main button was used. */
export const SR_APPLY = 'apply';
/** The role of "Delete" in a sheet that edits a part. */
export const SR_DELETE = 'delete';

export interface SrSheetResult<T> {
  readonly data?: T;
  readonly role?: string;
}

/**
 * Opens a sheet of the profile screens: as high as its content on a phone,
 * a centred dialog on a tablet, named by its title. The element marked
 * `data-sr-focus` takes the focus once it is shown.
 */
export async function openSrSheet<T>(
  modalController: ModalController,
  tablet: boolean,
  component: Type<unknown>,
  props: Record<string, unknown>,
  name: string,
  options: { canDismiss?: () => Promise<boolean> } = {},
): Promise<SrSheetResult<T>> {
  const modal = await modalController.create({
    component,
    cssClass: 'bq-sheet',
    ...(tablet ? {} : { breakpoints: [0, 1], initialBreakpoint: 1 }),
    componentProps: props,
    htmlAttributes: { 'aria-label': name },
    ...(options.canDismiss ? { canDismiss: options.canDismiss } : {}),
  });
  await modal.present();
  focusTarget(modal.querySelector<HTMLElement>('[data-sr-focus]'));
  const { data, role } = await modal.onWillDismiss<T>();
  return { data, role };
}

/**
 * Focuses the control of the element: the native button of an Ionic button,
 * the field or first button of a stepper, or the element itself.
 */
export function focusTarget(element: HTMLElement | null): void {
  const inner =
    element?.shadowRoot?.querySelector<HTMLElement>('button, input') ??
    element?.querySelector<HTMLElement>('input, button');
  (inner ?? element)?.focus();
}

/** Closes the sheet the element sits in. */
export async function closeSrSheet(
  from: EventTarget | null,
  data?: unknown,
  role = 'cancel',
): Promise<void> {
  const modal = (from as HTMLElement | null)?.closest('ion-modal');
  await modal?.dismiss(data, role);
}
