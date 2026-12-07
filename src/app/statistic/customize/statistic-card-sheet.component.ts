import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonList,
  IonToggle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { ReorderMove } from '../../../components/reorder-buttons/reorder-buttons.component';
import { MoveGroupComponent } from '../../../components/ui/move-group/move-group.component';
import { ToggleListRow } from '../../../components/ui/toggle-list/toggle-list.component';
import { WordsPipe } from '../../../pipes/words';

/** What the sheet of a card reads and changes through its list. */
export interface StatisticCardSheetHost {
  rows(): readonly ToggleListRow[];
  switchCard(key: string, on: boolean): Promise<void>;
  move(move: ReorderMove): Promise<void>;
}

/**
 * The sheet of a card in "… customize" (V5 T11): whether it shows on the
 * page, and its place with "Up" and "Down". It changes the card through the
 * list at once and follows it to its new place.
 */
@Component({
  selector: 'app-statistic-card-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonButton,
    IonIcon,
    IonContent,
    IonList,
    IonItem,
    IonToggle,
    MoveGroupComponent,
    WordsPipe,
  ],
  template: `
    <ion-header>
      <ion-toolbar class="bq-head bq-head--sheet bq-head--handle-room">
        <!-- prettier-ignore -->
        <div
          id="statistic-card-sheet-title"
          class="bq-sheet-title"
          role="heading"
          aria-level="1"
          tabindex="-1"
        >@for (word of row().name | words; track $index) {@if (!$first) {{{ ' ' }}}<span class="bq-word">{{ word }}</span>}</div>
        <ion-buttons slot="end">
          <ion-button [attr.aria-label]="'CLOSE' | translate" (click)="close()">
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <ion-list class="bq-rows" inset>
        <ion-item lines="none">
          <ion-toggle
            justify="space-between"
            [checked]="row().on"
            (ionChange)="switchCard($event.detail.checked)"
          >
            {{ 'STATISTIC_CARD_ON_PAGE' | translate }}
          </ion-toggle>
        </ion-item>
      </ion-list>
      <app-move-group
        idPrefix="statistic-card-sheet"
        [index]="index()"
        [count]="count()"
        [name]="row().name"
        (moved)="move($event)"
      />
    </ion-content>
  `,
  styles: `
    ion-list {
      margin-block-start: var(--bq-space-3);
    }

    /* Its words fit a line; hyphenated they only read worse (V5 6.13). */
    ion-toggle {
      hyphens: manual;
    }

    /* Below the grip the title keeps at least 16 of air (V5 T11); the shared
       room of the sheets (12) leaves 14 to the text. A title of large text no
       longer stands in the middle of the bar, so its room grows with it. */
    ion-header ion-toolbar.bq-head.bq-head--sheet.bq-head--handle-room {
      --padding-top: calc(var(--bq-space-3) + 0.25rem);
    }
  `,
})
export class StatisticCardSheetComponent {
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  public readonly list = input.required<StatisticCardSheetHost>();
  public readonly key = input.required<string>();

  protected readonly index = computed(() =>
    this.list()
      .rows()
      .findIndex((row) => row.key === this.key()),
  );
  protected readonly row = computed(() => this.list().rows()[this.index()]);
  protected readonly count = computed(() => this.list().rows().length);

  public constructor() {
    addIcons({ closeOutline });
    // Ionic shows its modal after the content is rendered; a focus before
    // would be lost.
    afterNextRender(() => {
      const modal = this.host.closest('ion-modal');
      const focus = () =>
        this.host
          .querySelector<HTMLElement>('#statistic-card-sheet-title')
          ?.focus();
      if (modal) {
        modal.addEventListener('ionModalDidPresent', focus, { once: true });
      } else {
        focus();
      }
    });
  }

  protected switchCard(on: boolean): void {
    void this.list().switchCard(this.key(), on);
  }

  protected move(move: ReorderMove): void {
    void this.list().move(move);
  }

  protected async close(): Promise<void> {
    await this.host.closest('ion-modal')?.dismiss(undefined, 'cancel');
  }
}
