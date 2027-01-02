import {
  computed,
  effect,
  inject,
  OutputEmitterRef,
  Signal,
  signal,
  Type,
} from '@angular/core';

import { IonModalToken, ModalController } from '@ionic/angular';

import {
  DiscardGuard,
  injectDiscardGuard,
} from '../../services/discardGuard/discard-guard';
import { UIImage } from '../../services/uiImage';

export interface EquipmentFormOptions {
  /** The values the form started from, compared with `current`. */
  readonly initial: () => unknown;
  readonly current: () => unknown;
  /** The form's `closed` output, where it also stands beside a list. */
  readonly closed?: OutputEmitterRef<boolean>;
  /** The entry the photo field puts its photos on, if the form has one. */
  readonly photos?: () => object;
}

export interface EquipmentForm {
  // Not `modal`: Ionic reserves that name on the component of a modal.
  readonly hostModal: HTMLIonModalElement | null;
  /** Beside the list, below the title of the page. */
  readonly headingLevel: 1 | 2;
  readonly guard: DiscardGuard;
  /** Whether something was changed, which closing asks about. */
  readonly changed: () => boolean;
  /** While a save runs: "Save" is held then. */
  readonly saving: Signal<boolean>;
  /** It is saved, and its modal closes. */
  readonly saved: Signal<boolean>;
  /** Says `closed` and, in a modal, closes it with 'saved' or 'closed'. */
  leave(saved: boolean, data?: unknown): Promise<void>;
  /**
   * Runs the save `write` unless one runs: a double tap would add the entry
   * twice. Until it ends, the form is neither closed nor left.
   */
  run(write: () => Promise<void>): Promise<void>;
}

/**
 * What the equipment forms share, in a modal on a phone and beside the list
 * on a wide tablet: the level of their title, how they close, the question
 * before closing with changes, and the files of photos added but not saved.
 * To be called while the form is constructed.
 */
export function injectEquipmentForm(
  options: EquipmentFormOptions,
): EquipmentForm {
  const hostModal = inject(IonModalToken, { optional: true });
  const saved = signal(false);
  const leave = async (isSaved: boolean, data?: unknown): Promise<void> => {
    // Beside the list the form is gone at once, or takes another entry.
    saved.set(isSaved && !!hostModal);
    options.closed?.emit(isSaved);
    await hostModal?.dismiss(data, isSaved ? 'saved' : 'closed');
  };
  const initial = computed(() => JSON.stringify(options.initial()));
  const saving = signal(false);
  const changed = () => JSON.stringify(options.current()) !== initial();
  const guard = injectDiscardGuard({
    changed,
    close: () => leave(false),
    saving,
  });
  const run = async (write: () => Promise<void>): Promise<void> => {
    if (saving()) {
      return;
    }
    saving.set(true);
    try {
      await write();
    } finally {
      saving.set(false);
    }
  };
  const photos = options.photos;
  if (photos) {
    const uiImage = inject(UIImage);
    // Only when the form goes away or takes another entry: beside the list
    // it stays on a tab change even after "discard", and may still be saved.
    // A saved photo is kept, as a stored entry refers to it.
    effect((onCleanup) => {
      const entry = photos();
      onCleanup(() => void uiImage.deleteAddedPhotos(entry));
    });
  }
  return {
    hostModal,
    headingLevel: hostModal ? 1 : 2,
    guard,
    changed,
    saving: saving.asReadonly(),
    saved: saved.asReadonly(),
    leave,
    run,
  };
}

/**
 * Opens an equipment form as a full screen modal, which guards its own
 * closing; resolves with what it closed with.
 */
export async function openFormModal<T = unknown>(
  modalController: ModalController,
  component: Type<unknown> & { readonly COMPONENT_ID: string },
  props: Record<string, unknown>,
): Promise<{ data?: T; role?: string }> {
  const modal = await modalController.create({
    component,
    id: component.COMPONENT_ID,
    componentProps: props,
  });
  await modal.present();
  return modal.onWillDismiss<T>();
}
