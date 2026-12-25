import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { documentTextOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { CARD_HEADS } from '../../../stores/brews/brew-card-heads';
import { boxLabel } from '../../../stores/brews/brew-field-rules';
import {
  BREW_FIELDS,
  BrewCard,
  BrewField,
  BrewFieldKey,
} from '../../../stores/brews/brew-fields';
import { formPreview } from '../../../stores/brews/brew-form-preview-rules';
import { hasPreparationDevice } from '../../../stores/brews/brew-visibility-rules';
import { clockText } from '../../../stores/core/clock-text';
import { NO_VALUE } from '../../../stores/core/number-text';
import {
  exampleSaid,
  FieldExample,
  fieldExample,
  presetText,
} from '../brew-field-examples';
import type { CustomParameters } from '../custom-parameter-editor';

/** A box of the form with an example in it. */
interface PreviewBox {
  readonly key: string;
  readonly name: string;
  /** "Grind size: 24 clicks, preset", "Time: empty". */
  readonly said: string;
  /** Either words or a number with its unit; an empty box has none of them. */
  readonly words?: string;
  readonly number?: string;
  readonly unit?: string;
  readonly isPreset: boolean;
  /** In a row of its own. */
  readonly isWide: boolean;
  /** Worked out, so nobody types it. */
  readonly isRead: boolean;
}

type FieldKind = BrewField['kind'];

const IN_WORDS: ReadonlySet<FieldKind> = new Set<FieldKind>([
  'choice',
  'choices',
  'text',
  'note',
  'photos',
]);

/** Kinds that take a row of their own in the form, too. */
const WIDE: ReadonlySet<FieldKind> = new Set<FieldKind>([
  'clock',
  'stars',
  'note',
  'photos',
]);

/** An example as this form writes it: with its unit, and seconds as on a clock. */
function asInForm(key: BrewFieldKey, example: string): string {
  const { kind, unit } = BREW_FIELDS[key];
  if (example && unit === '%') {
    return `${example} %`;
  }
  return kind === 'clock' && example.endsWith(' s')
    ? clockText(parseInt(example, 10))
    : example;
}

/**
 * How the form that is built anew looks with the fields of a method: its dark
 * head and its cards with example values, read only. It has the tag and the
 * inputs of `BrewFieldPreviewComponent`, which draws the form of today:
 * form-preview.ts says which of the two an app shows.
 */
@Component({
  selector: 'app-brew-field-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, NgTemplateOutlet, TranslatePipe],
  templateUrl: './brew-form-preview.component.html',
  styleUrl: './brew-form-preview.component.scss',
})
export class BrewFormPreviewComponent {
  private readonly language = appLanguage();
  private readonly t = appText();

  /** A method, or the template, which belongs to no method. */
  public readonly data = input.required<CustomParameters>();
  /** Changes with every change of the method, which keeps the same object. */
  public readonly version = input(0);

  protected readonly none = NO_VALUE;

  /** The method, or "Template". */
  protected readonly name = computed(() => {
    this.version();
    const data = this.data();
    return data instanceof Preparation ? data.name : this.t('FIELDS_TEMPLATE');
  });

  protected readonly form = computed(() => {
    this.version();
    const data = this.data();
    const isMethod = data instanceof Preparation;
    const machine =
      (isMethod && data.connectedPreparationDevice?.type) ||
      PreparationDeviceType.NONE;
    const { head, cards, menu } = formPreview(
      {
        ...data,
        use_custom_parameters: true,
        style_type: isMethod
          ? data.style_type
          : PREPARATION_STYLE_TYPE.POUR_OVER,
      },
      hasPreparationDevice(machine),
    );
    const boxes = (keys: readonly BrewFieldKey[]) =>
      keys.map((key) => this.fieldBox(key, data));
    return {
      head: head.map(boxes),
      cards: cards.map(({ card, fields }) => ({
        id: `brew-field-preview-${card}`,
        ...CARD_HEADS[card],
        boxes: [...this.devicesOf(card, machine), ...boxes(fields)],
      })),
      inMenu: menu.map((key) => this.t(boxLabel(key))).join(', '),
    };
  });

  /** "Preset as in the last brew · 5 fields", or nothing. */
  protected readonly source = computed(() => {
    const { head, cards } = this.form();
    const boxes = [...head.flat(), ...cards.flatMap((card) => card.boxes)];
    const count = boxes.filter((box) => box.isPreset).length;
    return presetText(count, this.language(), this.t);
  });

  public constructor() {
    addIcons({ documentTextOutline });
  }

  private fieldBox(key: BrewFieldKey, data: CustomParameters): PreviewBox {
    const example = fieldExample(key, data, this.language(), this.t);
    return this.box(
      key,
      boxLabel(key),
      { ...example, value: asInForm(key, example.value) },
      BREW_FIELDS[key].kind,
    );
  }

  /** What stands in a card besides fields: the machine of the method, and what measures. */
  private devicesOf(
    card: BrewCard,
    machine: PreparationDeviceType,
  ): PreviewBox[] {
    const device = (label: string, value: string) => [
      this.box(label, label, { value, isPreset: false }, 'choice'),
    ];
    switch (card) {
      case 'brewing':
        return hasPreparationDevice(machine)
          ? device(
              'PREPARATION_FORM_MACHINE',
              this.t(`PREPARATION_DEVICE.TYPE.${machine}`),
            )
          : [];
      case 'measuring':
        return device('PREPARATION_MACHINE_DEVICES', '');
      default:
        return [];
    }
  }

  private box(
    key: string,
    label: string,
    example: FieldExample,
    kind: FieldKind,
  ): PreviewBox {
    const name = this.t(label);
    const [number, ...unit] = example.value.split(' ');
    return {
      key,
      name,
      said: exampleSaid(name, example, this.t),
      ...(IN_WORDS.has(kind)
        ? { words: example.value }
        : { number, unit: unit.join(' ') }),
      isPreset: example.isPreset,
      isWide: WIDE.has(kind),
      isRead: kind === 'computed',
    };
  }
}
