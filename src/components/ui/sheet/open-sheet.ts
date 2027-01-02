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
  /**
   * The same, but no higher than a list to tick from needs: its search and its key stay where
   * they are, and what comes between them only takes from the list.
   */
  readonly steady?: boolean;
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
   * Aborted once there is nothing to choose any more, as a scale has begun the brew: the sheet
   * closes then as if somebody had closed it.
   */
  readonly end?: AbortSignal;
}

/**
 * How Ionic shows a `bq-sheet`: from the bottom of a phone in its one size, which
 * leaves a grip nothing to do; without breakpoints as a centred dialog on a tablet.
 */
export function sheetFrame(tablet: boolean) {
  return tablet
    ? {}
    : { breakpoints: [0, 1], initialBreakpoint: 1, handle: false };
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
    ...sheetFrame(options.tablet),
    componentProps: options.props,
    ...(options.id ? { id: options.id } : {}),
    ...dialogAttributes(options),
    ...(options.canDismiss ? { canDismiss: options.canDismiss } : {}),
    ...(options.above ? { focusTrap: false } : {}),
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
    'bq-sheet--steady': options.steady,
    'bq-sheet--wide': options.wide,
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
    element?.querySelector<HTMLElement>('input, textarea, button');
  (inner ?? element)?.focus();
}
