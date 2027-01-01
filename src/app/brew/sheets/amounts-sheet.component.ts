import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  type Signal,
} from '@angular/core';

import { IonContent, IonFooter } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { CellGridComponent } from '../../../components/ui/cell-grid/cell-grid.component';
import { CellComponent } from '../../../components/ui/cell/cell.component';
import type { ChoiceOption } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { SegmentComponent } from '../../../components/ui/segment/segment.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import { SheetKeysComponent } from '../../../components/ui/sheet-keys/sheet-keys.component';
import { closeSheet } from '../../../components/ui/sheet/open-sheet';
import type { BREW_QUANTITY_TYPES_ENUM } from '../../../enums/brews/brewQuantityTypes';
import { leaveField } from '../../../services/a11y/leave-field';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import type { FieldOfKind } from '../../../stores/brews/brew-fields';
import {
  positiveDecimal,
  typedNumberText,
} from '../../../stores/core/number-text';
import { beverageFromWeights } from '../../../stores/vessels/vessel-choice-rules';
import { calculatorKeys, TAKEN_OVER } from './calculator-keys';

/** How a brew stores the unit of an amount. */
export type UnitKey = keyof typeof BREW_QUANTITY_TYPES_ENUM;

/** An amount of a brew, whose unit can be chosen. */
export interface AmountUnit {
  readonly field: FieldOfKind<'amount'>;
  /** The key of its name. */
  readonly label: string;
  readonly unit: UnitKey;
}

const UNITS: readonly ChoiceOption<UnitKey>[] = [
  { value: 'GR', label: 'BREW_AMOUNT.GRAMS' },
  { value: 'ML', label: 'BREW_AMOUNT.MILLILITRES' },
];

/**
 * Grams or millilitres for each amount of a brew, which count at once, and the beverage from the
 * weight with its vessel, which closes the sheet as it is taken over.
 */
@Component({
  selector: 'app-amounts-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    CellComponent,
    CellGridComponent,
    IonContent,
    IonFooter,
    SegmentComponent,
    SheetEdgeComponent,
    SheetHeadComponent,
    SheetKeysComponent,
    TranslatePipe,
  ],
  templateUrl: './amounts-sheet.component.html',
  styleUrl: './calculator-sheet.scss',
})
export class AmountsSheetComponent {
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly text = appText();
  private readonly language = appLanguage();

  public readonly amounts = input.required<Signal<readonly AmountUnit[]>>();
  /** Grams of the vessel of the brew, 0 where nobody knows them. */
  public readonly vesselWeight = input(0);
  public readonly choose =
    input.required<(field: AmountUnit['field'], unit: UnitKey) => void>();

  protected readonly units = UNITS;
  protected readonly together = signal('');
  protected readonly vessel = linkedSignal(() =>
    this.typed(this.vesselWeight()),
  );
  protected readonly calculates = computed(() =>
    this.amounts()().some(({ field }) => field === 'brew_beverage_quantity'),
  );
  private readonly grams = computed(() => {
    const [together, vessel] = [this.together(), this.vessel()].map((text) =>
      positiveDecimal(text, this.language()),
    );
    return beverageFromWeights(together, vessel);
  });
  protected readonly result = computed(() => this.typed(this.grams()));
  protected readonly keys = computed(() =>
    calculatorKeys(this.text, 'BREW_AMOUNT.TAKE_WEIGHT', this.grams() > 0),
  );

  protected endTyping(): void {
    leaveField(this.host);
  }

  protected press(key: 'close' | 'take'): void {
    if (key === 'take') {
      void closeSheet(this.host, this.grams(), TAKEN_OVER);
    } else {
      this.close();
    }
  }

  protected close(): void {
    void closeSheet(this.host);
  }

  private typed(grams: number): string {
    return grams > 0 ? typedNumberText(grams, this.language()) : '';
  }
}
