import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
} from '@angular/core';

import { IonContent, IonFooter } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { CHOSEN_ROLE } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import {
  SheetKey,
  SheetKeysComponent,
} from '../../../components/ui/sheet-keys/sheet-keys.component';
import { closeSheet } from '../../../components/ui/sheet/open-sheet';
import { appText } from '../../../services/i18n/app-language';
import { storedText } from '../../../stores/beans/bean-page-rules';
import { orderedPacks } from '../../../stores/beans/pack-card-rules';
import { byLatestRoast, joinBags } from '../../../stores/beans/pack-join-rules';
import { PackSuggestion } from '../../../stores/beans/pack-suggestion-rules';
import { positiveDecimal } from '../../../stores/core/number-text';
import { BeanWhoComponent } from '../bean-who/bean-who.component';
import type { JoinChoice } from './bean-join-sheet.component';
import { bagRow } from './bean-join-texts';
import { BeanTickRowComponent } from './bean-tick-row.component';
import { injectPackTexts } from './join-context';
import { JoinTicks } from './join-ticks';

/** Closed with this role by "Don't suggest". */
export const NEVER_ROLE = 'never';

/** Bags of the same name and roaster, all ticked, to join or not to be asked about again. */
@Component({
  selector: 'app-bean-same-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    BeanTickRowComponent,
    BeanWhoComponent,
    IonContent,
    IonFooter,
    SheetEdgeComponent,
    SheetHeadComponent,
    SheetKeysComponent,
  ],
  template: `
    <app-sheet-head
      [title]="'BEAN_PACK_SAME_TITLE' | translate"
      (closed)="close()"
    />
    <ion-content>
      <app-sheet-edge />
      @let first = lead();
      <app-bean-who
        [bean]="first"
        [photo]="first.attachments?.[0]"
        [degree]="degree()"
      />
      @for (bag of bags(); track bag.key) {
        <app-bean-tick-row
          [class.next]="!$first"
          [row]="bag.row"
          [ticked]="ticks.has(bag)"
          (toggled)="ticks.toggle(bag)"
        />
      }
      <span #end class="bq-sheet-end"></span>
    </ion-content>
    <ion-footer class="ion-no-border">
      <app-sheet-keys [keys]="keys()" [below]="end" (pressed)="press($event)" />
    </ion-footer>
  `,
  styles: `
    app-bean-who {
      margin: calc(var(--bq-space-1) * 1.5) var(--bq-gutter) var(--bq-space-4);
    }
  `,
})
export class BeanSameSheetComponent {
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly texts = injectPackTexts();
  private readonly t = appText();

  public readonly suggestion = input.required<PackSuggestion>();

  /** The bag to brew with, whose name leads; those in stock come first. */
  protected readonly lead = computed(() => {
    const { beans } = this.suggestion();
    const inStock = beans.filter(({ finished }) => !finished);
    return orderedPacks(inStock, this.texts().usageOf)[0];
  });
  protected readonly degree = computed(() =>
    positiveDecimal(this.lead().roast_range),
  );
  private readonly suggested = computed(() =>
    joinBags(this.suggestion().beans).sort(byLatestRoast),
  );
  protected readonly bags = computed(() => {
    const name = storedText(this.lead().name).trim();
    return this.suggested().map((bag) => ({
      ...bag,
      row: bagRow(bag, name, this.texts()),
    }));
  });
  /** Not from the rows, whose texts change with the day: what was taken out stays out. */
  protected readonly ticks = new JoinTicks(this.suggested, true);
  protected readonly keys = computed((): SheetKey<'never' | 'join'>[] => [
    { press: 'never', text: this.t('BEAN_PACK_SAME_NEVER') },
    {
      press: 'join',
      text: this.t('BEAN_PACK_JOIN'),
      isMain: true,
      isWaiting: this.ticks.cards() < 2,
    },
  ]);

  protected close(): void {
    void closeSheet(this.host);
  }

  protected press(key: 'never' | 'join'): void {
    if (key === 'never') {
      void closeSheet(this.host, undefined, NEVER_ROLE);
      return;
    }
    const choice: JoinChoice = {
      uuids: this.ticks.uuids(),
      leftOut: this.ticks.leftOut(),
    };
    void closeSheet(this.host, choice, CHOSEN_ROLE);
  }
}
