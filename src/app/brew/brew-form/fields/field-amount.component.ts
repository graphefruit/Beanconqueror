import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { analyticsOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import {
  BREW_FIELDS,
  type BrewFieldKey,
  type FieldTool,
} from '../../../../stores/brews/brew-fields';
import type { FieldView } from '../../../../stores/brews/field-view';
import type { Told } from '../told';
import { FieldCellComponent } from './field-cell.component';

interface ToolKey {
  readonly tool: FieldTool;
  /** The key of its one word. */
  readonly word: string;
  /** The key of what a screen reader says, which holds that word. */
  readonly name: string;
  readonly icon?: string;
  readonly told: Told;
}

/** In the order in which they stand. */
const TOOL_KEYS: readonly ToolKey[] = [
  {
    tool: 'brixCalculator',
    word: 'BREW_AMOUNT.BRIX',
    name: 'A11Y.CALCULATE_BRIX_TO_TDS',
    told: { do: 'open', sheet: 'brix' },
  },
  {
    tool: 'refractometer',
    word: 'BREW_AMOUNT.READ',
    name: 'A11Y.READ_FROM_REFRACTOMETER',
    icon: 'beanconqueror-nodo-pipette',
    told: { do: 'take', field: 'tds', from: 'refractometer' },
  },
  {
    tool: 'extractionChart',
    word: 'BREW_AMOUNT.CHART',
    name: 'A11Y.SHOW_EXTRACTION_CHART',
    icon: 'analytics-outline',
    told: { do: 'open', sheet: 'extraction' },
  },
];

/** Whether a field can have one of these keys, by what it is and not by what can be used now. */
export function hasToolKeys(field: BrewFieldKey): boolean {
  const tools = BREW_FIELDS[field].tools ?? [];
  return TOOL_KEYS.some(({ tool }) => tools.includes(tool));
}

/** An amount or another number of the result, with the keys that help to find it. */
@Component({
  selector: 'app-field-amount',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FieldCellComponent, IonIcon, TranslatePipe],
  styles: `
    :host {
      display: contents;
    }

    [aria-disabled='true'] {
      opacity: 0.6;
      cursor: default;
    }
  `,
  template: `
    <app-field-cell [view]="view()" (told)="told.emit($event)">
      @for (key of keys(); track key.tool) {
        <button
          bqEnd
          type="button"
          class="bq-outline-pill"
          [attr.aria-label]="key.name | translate"
          [attr.aria-disabled]="key.isBusy || null"
          [attr.aria-haspopup]="key.told.do === 'open' ? 'dialog' : null"
          (click)="press(key)"
        >
          @if (key.icon; as icon) {
            <ion-icon [name]="icon" aria-hidden="true" />
          }
          {{ key.word | translate }}
        </button>
      }
    </app-field-cell>
  `,
})
export class FieldAmountComponent {
  public readonly view = input.required<FieldView>();
  public readonly told = output<Told>();

  protected readonly keys = computed(() => {
    const { tools, isReading = false } = this.view();
    return TOOL_KEYS.filter(({ tool }) => tools.includes(tool)).map((key) =>
      isReading && key.tool === 'refractometer'
        ? {
            ...key,
            word: 'BREW_AMOUNT.READS',
            name: 'BREW_AMOUNT.READS_SAID',
            isBusy: true,
          }
        : { ...key, isBusy: false },
    );
  });

  constructor() {
    addIcons({ analyticsOutline });
  }

  protected press({ told, isBusy }: { told: Told; isBusy: boolean }): void {
    if (!isBusy) {
      this.told.emit(told);
    }
  }
}
