import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

import { WordsPipe } from '../../../../pipes/words';
import { appText } from '../../../../services/i18n/app-language';
import type { BrewFieldKey } from '../../../../stores/brews/brew-fields';
import type {
  ChosenField,
  FieldView,
} from '../../../../stores/brews/field-view';
import { NO_VALUE } from '../../../../stores/core/number-text';
import type { BrewSheet, Told } from '../told';

const SHEETS: Readonly<Record<ChosenField, BrewSheet>> = {
  bean_type: 'bean',
  method_of_preparation: 'method',
  mill: 'mill',
  water: 'water',
  method_of_preparation_tool: 'tools',
  vessel: 'vessel',
  set_custom_brew_time: 'timeOfDay',
};

/** Its weight stands beside its name. */
const WIDE: ReadonlySet<BrewFieldKey> = new Set<BrewFieldKey>(['vessel']);

let nextId = 0;

/** The box of a field that is chosen in a sheet: a tap on it opens that. */
@Component({
  selector: 'app-field-choice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, WordsPipe],
  templateUrl: './field-choice.component.html',
  styleUrl: './field-choice.component.scss',
  // A name on it is hyphenated as on every redesigned page, wherever the box stands.
  host: { class: 'bq-page' },
})
export class FieldChoiceComponent {
  private readonly translated = appText();

  public readonly view = input.required<FieldView>();
  public readonly told = output<Told>();

  protected readonly none = NO_VALUE;
  protected readonly freshId = `field-choice-${nextId++}-fresh`;
  protected readonly name = computed(() => this.translated(this.view().label));
  protected readonly isWide = computed(() => WIDE.has(this.view().key));
  protected readonly isLocked = computed(() => this.view().state === 'locked');
  /** "Vessel, Hario jug, 238 g taken off". */
  protected readonly said = computed(() => {
    const { text, note } = this.view();
    return [this.name(), text || this.translated('A11Y.CELL_EMPTY'), note]
      .filter(Boolean)
      .join(', ');
  });
  protected readonly freshSaid = computed(() =>
    this.view().fresh ? this.translated('BREW_FIELD.FRESH') : undefined,
  );

  public constructor() {
    addIcons({ chevronForwardOutline });
  }

  protected open(key: HTMLElement): void {
    if (this.isLocked()) {
      return;
    }
    // A sheet gives the focus back to what had it, and WebKit gives none to a key that is tapped.
    key.focus();
    const sheet = SHEETS[this.view().key as ChosenField];
    this.told.emit({ do: 'open', sheet });
  }
}
