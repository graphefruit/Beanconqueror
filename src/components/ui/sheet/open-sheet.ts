import { Type } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { endAbove } from './end-above';

export interface SheetOptions {
  readonly component: Type<unknown>;
  readonly props: Record<string, unknown>;
  readonly tablet: boolean;
  /** For a sheet that closes itself by its id, not with `closeSheet`. */
  readonly id?: string;
  /** Dialog name, for sheets whose title alone does not name them. */
  readonly label?: string;
  /** Says why something stopped and asks what next: an alert dialog. */
  readonly alert?: boolean;
  readonly canDismiss?: () => Promise<boolean>;
  /**
   * Once the sheet is shown, focus the element marked `data-sr-focus`
   * (true) or the title, so a screen reader starts at it, not on the dialog.
   */
  readonly focus?: boolean | 'title';
  /**
   * 90 % high from the start, whatever it shows, so a search or an opened
   * group never moves what is on top.
   */
  readonly tall?: boolean;
  /** A dialog of 600 on a tablet, for a picture beside its controls. */
  readonly wide?: boolean;
  /**
   * Dims what lies behind without blurring it: the sheet changes it, and the
   * change is to be seen at once.
   */
  readonly seeThrough?: boolean;
  /**
   * What stays in use while the sheet is open, the bar of a brew that runs: the sheet ends at its
   * upper edge, and tap, Tab and screen reader reach it, but nothing else that lies behind.
   */
  readonly above?: HTMLElement;
  /**
   * The look of the sheets in the form of a brew: as light as a card and without a grip, its rows
   * directly on it, what is chosen or switched on in red. With a search it is `tall` by itself.
   */
  readonly flat?: boolean;
  /**
   * Aborted once there is nothing to choose any more, as a scale has begun the brew: the sheet
   * closes then as if somebody had closed it.
   */
  readonly end?: AbortSignal;
}

export interface SheetResult<T> {
  readonly data?: T;
  readonly role?: string;
}

/**
 * Opens a sheet: as high as its content on a phone, a centred dialog on a
 * tablet. Resolves its answer and the role it closed with.
 */
export async function openSheet<T>(
  modalController: ModalController,
  options: SheetOptions,
): Promise<SheetResult<T>> {
  const modal = await modalController.create({
    component: options.component,
    cssClass: classesOf(options),
    // One size only, so the grip has nothing to cycle: 'none' takes it out
    // of the tab order and the labels service hides it from screen readers.
    ...(options.tablet
      ? {}
      : { breakpoints: [0, 1], initialBreakpoint: 1, handleBehavior: 'none' }),
    componentProps: options.props,
    ...(options.id ? { id: options.id } : {}),
    ...dialogAttributes(options),
    ...(options.canDismiss ? { canDismiss: options.canDismiss } : {}),
    ...(options.above ? { focusTrap: false } : {}),
    ...(options.flat ? { handle: false } : {}),
  });
  if (options.above) {
    endAbove(modal, options.above);
  }
  await modal.present();
  if (options.focus === 'title') {
    modal.querySelector<HTMLElement>('h1')?.focus();
  } else if (options.focus) {
    focusTarget(modal.querySelector<HTMLElement>('[data-sr-focus]'));
  }
  const close = () => void modal.dismiss(undefined, 'cancel');
  if (options.end?.aborted) {
    close();
  }
  options.end?.addEventListener('abort', close);
  const { data, role } = await modal.onWillDismiss<T>();
  options.end?.removeEventListener('abort', close);
  return { data, role };
}

function classesOf(options: SheetOptions): string | string[] {
  const looks = Object.entries({
    'bq-sheet--tall': options.tall,
    'bq-sheet--wide': options.wide,
    'bq-sheet--flat': options.flat,
    // A blur over a brew that runs would be drawn anew with every reading.
    'bq-sheet--see-through': options.seeThrough || options.above,
    'bq-sheet--above': options.above,
  }).filter(([, wanted]) => wanted);
  return looks.length > 0
    ? ['bq-sheet', ...looks.map(([name]) => name)]
    : 'bq-sheet';
}

/** Name and role of the dialog; Ionic hands them from the host on to it. */
function dialogAttributes(options: SheetOptions): {
  htmlAttributes?: Record<string, string>;
} {
  if (!options.label && !options.alert) {
    return {};
  }
  return {
    htmlAttributes: {
      ...(options.label ? { 'aria-label': options.label } : {}),
      ...(options.alert ? { role: 'alertdialog' } : {}),
    },
  };
}

/** Closes the sheet the element sits in. */
export async function closeSheet(
  from: EventTarget | null,
  data?: unknown,
  role = 'cancel',
): Promise<void> {
  const modal = (from as HTMLElement | null)?.closest('ion-modal');
  await modal?.dismiss(data, role);
}

/**
 * Focuses the control of the element: the native button of an Ionic button,
 * the field or first button of a stepper, or the element itself.
 */
function focusTarget(element: HTMLElement | null): void {
  const inner =
    element?.shadowRoot?.querySelector<HTMLElement>('button, input') ??
    element?.querySelector<HTMLElement>('input, button');
  (inner ?? element)?.focus();
}
