import { inject, Service, Signal, signal } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { StartAnswer, StartView } from '../../stores/settings/start-data-rules';
import { StartDataPageComponent } from './start-data-page.component';

export const START_PAGE_ID = 'start-data-page';

/** What the page reads and how it answers. */
export interface StartPageFlow {
  readonly view: Signal<StartView | undefined>;
  give(answer: StartAnswer): void;
}

/**
 * The page the start shows when its data needs a decision: a backup that
 * holds more than the device, data that came back, or a database that
 * cannot be read. One page for all of them, so changing what it shows does
 * not open and close it each time. The start decides; the page shows.
 */
@Service()
export class StartPage implements StartPageFlow {
  private readonly modalController = inject(ModalController);
  private readonly shown = signal<StartView | undefined>(undefined);
  public readonly view = this.shown.asReadonly();
  private modal: HTMLIonModalElement | undefined;
  private waiting: ((answer: StartAnswer) => void) | undefined;

  /** Shows `view`; the page opens with the first one. */
  public async show(view: StartView): Promise<void> {
    this.shown.set(view);
    if (this.modal) {
      return;
    }
    this.modal = await this.modalController.create({
      component: StartDataPageComponent,
      id: START_PAGE_ID,
      componentProps: { flow: this },
      backdropDismiss: false,
      // Only the start closes it, once a way was chosen.
      canDismiss: (_data, role) => Promise.resolve(role === 'start'),
    });
    await this.modal.present();
  }

  /** Resolves with the next answer of the page. */
  public answer(): Promise<StartAnswer> {
    return new Promise((resolve) => (this.waiting = resolve));
  }

  public give(answer: StartAnswer): void {
    const waiting = this.waiting;
    this.waiting = undefined;
    waiting?.(answer);
  }

  /** Closes the page; never rejects. */
  public async close(): Promise<void> {
    const modal = this.modal;
    this.modal = undefined;
    // A page Ionic took away already is closed as well.
    await modal?.dismiss(undefined, 'start').catch(() => false);
    this.shown.set(undefined);
  }
}
