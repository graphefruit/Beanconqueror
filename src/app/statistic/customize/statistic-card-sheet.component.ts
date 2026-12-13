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
import { WordsPipe } from '../../../pipes/words';
import { StatisticPageId } from '../../../stores/statistics/statistic-card-rules';
import { injectStatisticTexts } from '../statistic-texts';
import { CARD_TITLES } from '../statistic-view';
import { statisticCardList } from './statistic-card-list';

/**
 * The sheet of a card in "… customize" (V5 T11): whether it shows on the
 * page, and its place with "Up" and "Down". It changes the card in the
 * settings at once and follows it to its new place.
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
        >@for (word of name() | words; track $index) {@if (!$first) {{{ ' ' }}}<span class="bq-word">{{ word }}</span>}</div>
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
        [index]="index()"
        [count]="count()"
        [name]="name()"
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
  `,
})
export class StatisticCardSheetComponent {
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  private readonly texts = injectStatisticTexts();

  public readonly page = input.required<StatisticPageId>();
  public readonly key = input.required<string>();

  private readonly cards = statisticCardList(() => this.page());
  protected readonly index = computed(() =>
    this.cards.order().findIndex((card) => card.id === this.key()),
  );
  protected readonly row = computed(() => this.cards.order()[this.index()]);
  protected readonly name = computed(() =>
    this.texts().translate(CARD_TITLES[this.row().id]),
  );
  protected readonly count = computed(() => this.cards.order().length);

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
    void this.cards.switchCard(this.key(), on);
  }

  protected move(move: ReorderMove): void {
    void this.cards.move(move);
  }

  protected async close(): Promise<void> {
    await this.host.closest('ion-modal')?.dismiss(undefined, 'cancel');
  }
}
