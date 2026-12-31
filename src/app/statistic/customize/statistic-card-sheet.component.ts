import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
} from '@angular/core';

import { IonContent, IonItem, IonList, IonToggle } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { ReorderMove } from '../../../components/reorder-buttons/reorder-buttons.component';
import { MoveGroupComponent } from '../../../components/ui/move-group/move-group.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import { injectStatisticTexts } from '../statistic-texts';
import {
  cardTexts,
  CustomizedPage,
  statisticCardList,
} from './statistic-card-list';

/**
 * The sheet of a card in "… customize": whether it shows on the
 * page, and its place with "Up" and "Down". It changes the card in the
 * settings at once and follows it to its new place.
 */
@Component({
  selector: 'app-statistic-card-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    SheetEdgeComponent,
    SheetHeadComponent,
    TranslatePipe,
    IonContent,
    IonList,
    IonItem,
    IonToggle,
    MoveGroupComponent,
  ],
  template: `
    <app-sheet-head [title]="name()" (closed)="close()" />
    <ion-content>
      <app-sheet-edge />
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

    /* Its words fit a line; hyphenated they only read worse. */
    ion-toggle {
      hyphens: manual;
    }
  `,
})
export class StatisticCardSheetComponent {
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  private readonly texts = injectStatisticTexts();

  public readonly page = input.required<CustomizedPage>();
  public readonly key = input.required<string>();

  private readonly cards = statisticCardList(() => this.page());
  protected readonly index = computed(() =>
    this.cards.order().findIndex((card) => card.id === this.key()),
  );
  protected readonly row = computed(() => this.cards.order()[this.index()]);
  protected readonly name = computed(() =>
    this.texts().translate(cardTexts(this.row().id).title),
  );
  protected readonly count = computed(() => this.cards.order().length);

  public constructor() {
    // Ionic shows its modal after the content is rendered; a focus before
    // would be lost.
    afterNextRender(() => {
      const modal = this.host.closest('ion-modal');
      const focus = () => this.host.querySelector('h1').focus();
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
