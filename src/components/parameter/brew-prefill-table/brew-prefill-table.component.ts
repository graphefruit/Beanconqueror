import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
} from '@angular/core';

import { IonButton, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmarkOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import {
  focusAfterRender,
  keepInPlace,
} from '../../../services/a11y/focus-when-shown';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { BrewOrderField } from '../../../stores/brews/brew-field-order-rules';
import { brewFieldRows } from '../../../stores/brews/brew-field-rows-rules';
import { pluralKey } from '../../../stores/core/plural-key';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { largeTextOfApp } from '../../ui/cell-grid/large-text';
import { NoteCardComponent } from '../../ui/note-card/note-card.component';
import { SwitchRowComponent } from '../../ui/switch-row/switch-row.component';
import {
  BrewParametersChange,
  CustomParameterEditor,
  CustomParameters,
  injectTakeOver,
  METHOD_FIELDS_DIALOG,
  takeOverChange,
} from '../custom-parameter-editor';
import { ShownChanges } from '../shown-changes';
import { isBrewQuantityFixed } from '../shown-style';

type Entry = 'fresh' | 'repeated';

/** Whether a new brew and a repeated one take a field over, as columns of the table. */
const COLUMNS: readonly {
  readonly entry: Entry;
  readonly name: string;
  readonly short: string;
  readonly said: string;
}[] = [
  {
    entry: 'fresh',
    name: 'FIELDS_COLUMN_NEW',
    short: 'FIELDS_COLUMN_NEW_SHORT',
    said: 'FIELDS_PREFILL_NEW_SCREEN_READER',
  },
  {
    entry: 'repeated',
    name: 'FIELDS_COLUMN_REPEAT',
    short: 'FIELDS_COLUMN_REPEAT_SHORT',
    said: 'FIELDS_PREFILL_REPEAT_SCREEN_READER',
  },
];

/**
 * What fills itself in of a new and of a repeated brew (tab "Prefill"): the switches for all
 * fields, a warning where a brew is prefilled although the switch shown is off, and a table of
 * the fields that the form has. Where the choice of the template counts, the table only shows
 * it. The first change of a method that follows the template takes own fields.
 */
@Component({
  selector: 'app-brew-prefill-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    IonButton,
    IonIcon,
    NoteCardComponent,
    SwitchRowComponent,
  ],
  templateUrl: './brew-prefill-table.component.html',
  styleUrl: './brew-prefill-table.component.scss',
})
export class BrewPrefillTableComponent {
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly t = appText();
  private readonly language = appLanguage();
  private readonly settings = inject(SettingsStore).settings;
  private readonly dialog = inject(METHOD_FIELDS_DIALOG, { optional: true });
  private readonly editor = new CustomParameterEditor();
  private readonly takeOverOf = injectTakeOver();
  protected readonly large = largeTextOfApp();

  public readonly data = input.required<CustomParameters>();
  /** The name of the method, for what is said of it. */
  public readonly name = input.required<string>();
  /** Changes with every change of a method made beside the table. */
  public readonly version = input(0);
  /** A choice was changed; a method changes in place. */
  public readonly changed = output<void>();
  /** Asks for the template, at this tab. */
  public readonly toTemplate = output<void>();

  private readonly changes = new ShownChanges(() => this.changed.emit());

  private readonly shown = computed(() => {
    this.changes.count();
    this.version();
    const data = this.data();
    const ownFields = data instanceof Preparation && data.use_custom_parameters;
    return {
      data,
      ownFields,
      takes: this.takeOverOf(data),
      fresh: data.manage_parameters.set_last_coffee_brew === true,
      method:
        data.default_last_coffee_parameters.method_of_preparation === true,
      repeat: data.repeat_coffee_parameters.repeat_coffee_active === true,
    };
  });

  protected readonly kind = computed(() => {
    const { data, ownFields } = this.shown();
    return data instanceof Preparation
      ? ownFields
        ? 'own'
        : 'following'
      : 'template';
  });

  /** The switches for all fields, each with what it does now. */
  protected readonly switches = computed(() => {
    const { fresh, method, repeat } = this.shown();
    return { fresh, method, repeat, ...this.prefillHints() };
  });

  /** What switching prefilling on or off means; '' where there is nothing to say. */
  private prefillHints(): { freshHint: string; freshHintOff: string } {
    const kind = this.kind();
    if (kind === 'template') {
      return {
        freshHint: 'FIELDS_PREFILL_TEMPLATE_ON',
        freshHintOff: 'FIELDS_PREFILL_TEMPLATE_OFF',
      };
    }
    const templateStarts =
      this.settings().manage_parameters.set_last_coffee_brew === true;
    if (!templateStarts) {
      return { freshHint: '', freshHintOff: '' };
    }
    return {
      freshHint:
        kind === 'own' ? 'FIELDS_PREFILL_OWN_ON' : 'FIELDS_PREFILL_FOLLOWS_ON',
      freshHintOff: 'FIELDS_PREFILL_OWN_OFF',
    };
  }

  /** A brew is prefilled although the switch is off, and why. */
  protected readonly warning = computed(() => {
    const { takes } = this.shown();
    const name = this.name();
    if (takes.despite === 'stored') {
      return { stored: true, text: this.t('FIELDS_DESPITE_STORED', { name }) };
    }
    if (takes.despite !== 'template') {
      return undefined;
    }
    const count = takes.fresh.length;
    return {
      stored: false,
      text:
        count === 0
          ? this.t('FIELDS_DESPITE_NONE')
          : this.t(
              pluralKey('FIELDS_DESPITE_TEMPLATE', count, this.language()),
              { name, count },
            ),
    };
  });

  /** A new brew has a column only where it takes something over, or could. */
  protected readonly columns = computed(() => {
    const { starts } = this.shown().takes;
    return COLUMNS.filter(({ entry }) => entry !== 'fresh' || starts);
  });

  /** Whose choice each column shows; only said where one cannot be changed here. */
  protected readonly sources = computed(() => {
    const { takes, ownFields } = this.shown();
    const columns = this.columns();
    return columns.some(({ entry }) => takes.fixed[entry])
      ? columns.map(({ entry, name }) => ({
          column: name,
          text: takes.fixed[entry]
            ? 'FIELDS_CHOICE_TEMPLATE'
            : ownFields
              ? 'FIELDS_CHOICE_OWN'
              : 'FIELDS_CHOICE_HERE',
        }))
      : undefined;
  });

  protected readonly rows = computed(() => {
    const { data, ownFields, takes } = this.shown();
    const columns = this.columns();
    return brewFieldRows(data, isBrewQuantityFixed(data), takes, ownFields)
      .filter((row) => row.fresh && takes.inForm.includes(row.key))
      .map((row) => ({
        key: row.key,
        name: this.t(row.label),
        cells: columns.map(({ entry, name, said }) => ({
          entry,
          column: name,
          said,
          on: takes.chosen[entry].has(row.key),
          fixed: takes.fixed[entry],
        })),
      }));
  });

  public constructor() {
    addIcons({ checkmarkOutline });
  }

  protected switchPrefill(on: boolean): Promise<void> {
    return this.change('[data-switch=prefill]', {
      manage_parameters: { set_last_coffee_brew: on },
    });
  }

  protected switchMethod(on: boolean): Promise<void> {
    return this.change('[data-switch=method]', {
      default_last_coffee_parameters: { method_of_preparation: on },
    });
  }

  protected switchRepeat(on: boolean): Promise<void> {
    return this.change('[data-switch=repeat]', {
      repeat_coffee_parameters: { repeat_coffee_active: on },
    });
  }

  protected switchCell(
    entry: Entry,
    key: BrewOrderField,
    on: boolean,
  ): Promise<void> {
    return this.change(
      `[data-cell=${entry}-${key}]`,
      takeOverChange(this.data(), entry, key, on),
    );
  }

  /** The own choice counts from now on, beside what the template has on. */
  protected async chooseHere(): Promise<void> {
    await this.switchPrefill(true);
    this.focusSwitch();
  }

  protected async switchOffStored(): Promise<void> {
    await this.changes.show(
      this.dialog?.switchOffStored() ?? Promise.resolve(),
    );
    this.changes.changed();
    this.focusSwitch();
  }

  /** The button that was used is gone with its warning. */
  private focusSwitch(): void {
    focusAfterRender(this.injector, () =>
      this.host.querySelector<HTMLElement>('[data-switch=prefill] ion-toggle'),
    );
  }

  /** Stores `change`, which was made with what `control` finds. */
  private async change(
    control: string,
    change: BrewParametersChange,
  ): Promise<void> {
    keepInPlace(this.host.querySelector(control));
    await this.changes.show(this.editor.change(this.data(), change));
    this.changes.changed();
  }
}
