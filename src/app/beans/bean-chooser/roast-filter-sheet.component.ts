import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
} from '@angular/core';

import { IonContent, IonRange, ModalController } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import {
  SheetKey,
  SheetKeysComponent,
} from '../../../components/ui/sheet-keys/sheet-keys.component';
import { closeSheet, openSheet } from '../../../components/ui/sheet/open-sheet';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import type { RoastRange } from '../../../stores/beans/bean-filter-sheet-rules';
import { numberText } from '../../../stores/core/number-text';
import { BeanDateRowComponent } from '../bean-form/bean-date-row.component';

/** What the sheet is told. */
interface RoastToChoose {
  readonly roast: RoastRange;
  /** Every roast there is. */
  readonly whole: RoastRange;
  /** How the app writes a day. */
  readonly format: string;
}

/** Asks how dark and when the beans are roasted; undefined when it was closed. */
export async function chooseRoast(
  modalController: ModalController,
  tablet: boolean,
  given: RoastToChoose,
): Promise<RoastRange | undefined> {
  const { data } = await openSheet<RoastRange>(modalController, {
    component: RoastFilterSheetComponent,
    props: { ...given },
    tablet,
  });
  return data;
}

/** The roast that the beans of a list are narrowed to: from which degree to which, and the days. */
@Component({
  selector: 'app-roast-filter-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BeanDateRowComponent,
    IonContent,
    IonRange,
    RangeNameDirective,
    SheetEdgeComponent,
    SheetHeadComponent,
    SheetKeysComponent,
    TranslatePipe,
  ],
  styleUrl: './roast-filter-sheet.component.scss',
  host: { class: 'bq-page' },
  template: `
    <app-sheet-head
      [title]="'BEAN_DETAIL_GROUP_ROAST' | translate"
      (closed)="close()"
    />
    <ion-content>
      <app-sheet-edge />
      <div class="degree">
        <p aria-hidden="true">
          <span>{{ 'BEAN_DATA_ROAST_NAME' | translate }}</span>
          <span class="chosen bq-figure">{{ degree() }}</span>
        </p>
        <ion-range
          [rangeLabel]="'BEAN_DATA_ROAST_NAME' | translate"
          [min]="whole().lower"
          [max]="whole().upper"
          [step]="0.5"
          dualKnobs="true"
          [value]="{ lower: chosen().lower, upper: chosen().upper }"
          (ionInput)="dragged.set($event.detail.value)"
          (ionChange)="chooseDegree($event.detail.value)"
        />
      </div>
      <div class="days">
        <app-bean-date-row
          label="A11Y.ROAST_DATE_FROM"
          [value]="chosen().from"
          [format]="format()"
          [steady]="true"
          (valueChange)="change({ from: $event })"
        />
        <app-bean-date-row
          label="A11Y.ROAST_DATE_TO"
          [value]="chosen().to"
          [format]="format()"
          [steady]="true"
          (valueChange)="change({ to: $event })"
        />
      </div>
      <span #end class="bq-sheet-end"></span>
    </ion-content>
    <app-sheet-keys [keys]="keys()" [below]="end" (pressed)="press($event)" />
  `,
})
export class RoastFilterSheetComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly t = appText();
  private readonly language = appLanguage();

  public readonly roast = input.required<RoastRange>();
  public readonly whole = input.required<RoastRange>();
  public readonly format = input('DD.MM.YYYY');

  protected readonly chosen = linkedSignal(() => this.roast());
  /** Where the knobs are, also while one is dragged. */
  protected readonly dragged = linkedSignal<unknown>(() => this.chosen());
  protected readonly degree = computed(() => {
    const { lower, upper } = this.dragged() as RoastRange;
    const number = (value: number) =>
      numberText(value, this.language(), { max: 1 });
    return `${number(lower)}–${number(upper)}`;
  });
  protected readonly keys = computed((): SheetKey<'reset' | 'take'>[] => [
    { press: 'reset', text: this.t('LIST_FILTER_RESET') },
    { press: 'take', text: this.t('LIST_FILTER_DONE'), isMain: true },
  ]);

  protected change(change: Partial<RoastRange>): void {
    this.chosen.update((roast) => ({ ...roast, ...change }));
  }

  /** Ionic gives the two knobs of a range as an object. */
  protected chooseDegree(value: unknown): void {
    if (typeof value === 'object' && value !== null) {
      const { lower, upper } = value as RoastRange;
      this.change({ lower, upper });
    }
  }

  protected press(key: 'reset' | 'take'): void {
    if (key === 'reset') {
      this.chosen.set(this.whole());
    } else {
      this.close(this.chosen());
    }
  }

  protected close(roast?: RoastRange): void {
    void closeSheet(this.host.nativeElement, roast, roast && 'choose');
  }
}
