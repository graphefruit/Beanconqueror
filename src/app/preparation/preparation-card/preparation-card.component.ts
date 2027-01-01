import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import { CardActionsComponent } from '../../../components/ui/card-actions/card-actions.component';
import {
  CardValue,
  CardValuesComponent,
} from '../../../components/ui/card-values/card-values.component';
import {
  ListRowComponent,
  SublineGroup,
} from '../../../components/ui/list-row/list-row.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../stores/core/read-only';
import { preparationBar } from '../../../stores/preparations/preparation-action-rules';
import { preparationCardFacts } from '../../../stores/preparations/preparation-card-rules';
import {
  cardKeys,
  EquipmentWording,
  saidAfterName,
} from '../../equipment/equipment-wording';
import { PreparationMenu } from '../preparation-menu';

const MACHINE_STATE_KEYS = {
  on: 'PREPARATION_LIST_MACHINE_ON',
  standby: 'PREPARATION_LIST_MACHINE_STANDBY',
  offline: 'PREPARATION_LIST_MACHINE_OFFLINE',
} as const;

/**
 * The card of a method: its picture, the name, below it its style, or its
 * machine with the state the menu learned, then at their fixed places its
 * brews and last use. Opened, its tools and whether it has fields of its own
 * follow, then the row to all details and Edit · Brew (Barista, Restore) ·
 * "…" as the last line. A long press opens the sheet of "…" as well. Screen
 * readers reach the sheet by "…" only: a web view gives an element no named
 * actions. The page carries out the actions.
 */
@Component({
  selector: 'app-preparation-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: [
    '../../equipment/equipment-card.scss',
    './preparation-card.component.scss',
  ],
  host: {
    '[attr.data-preparation]': 'preparation().config.uuid',
    '[class.lifted]': 'menuOpen()',
  },
  imports: [
    ListRowComponent,
    CardActionsComponent,
    CardValuesComponent,
    ThumbComponent,
  ],
  template: `
    <app-list-row
      leadFill
      [title]="preparation().name"
      [subtitle]="subtitle()"
      [said]="said()"
      [expanded]="expanded()"
      [current]="current()"
      [panelId]="panelId()"
      (toggled)="toggled.emit()"
      (held)="more.emit()"
    >
      <app-thumb
        bqLead
        size="edge"
        [icon]="facts().picture.icon"
        [image]="facts().picture.image"
        [photo]="facts().picture.photo"
      />
      @if (places(); as values) {
        <app-card-values
          bqValues
          [places]="2"
          labels="before"
          [values]="values"
        />
      }
      <!-- Projected content is built even where it is not shown: only on an
           open card. -->
      @if (expanded() && extras().length > 0) {
        <app-card-values bqExtra [values]="extras()" />
      }
      @if (expanded()) {
        <app-card-actions
          details
          [actions]="bar()"
          [name]="preparation().name"
          [menuOpen]="menuOpen()"
          (action)="action.emit($event)"
          (more)="more.emit()"
        />
      }
    </app-list-row>
  `,
})
export class PreparationCardComponent {
  private readonly usageStore = inject(BrewUsageStore);
  private readonly words = inject(EquipmentWording);
  /** What the menu learned of the machines. */
  private readonly powers = inject(PreparationMenu).powers;

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  public readonly expanded = input(false);
  public readonly menuOpen = input(false);
  /** Beside the detail on a wide tablet: the head chooses, the shown one is current. */
  public readonly current = input<boolean | undefined>(undefined);
  public readonly toggled = output<void>();
  /** A key of an opened card: its role. */
  public readonly action = output<string>();
  /** "…" of an opened card, or a long press on the card. */
  public readonly more = output<void>();

  protected readonly facts = computed(() =>
    preparationCardFacts(
      this.preparation(),
      this.usageStore.byPreparation().get(this.preparation().config.uuid),
      this.powers().get(this.preparation().config.uuid) ?? 'checking',
    ),
  );

  protected readonly panelId = computed(
    () => `preparation-${this.preparation().config.uuid}-actions`,
  );

  protected readonly bar = computed(() =>
    cardKeys(preparationBar(this.preparation())),
  );

  /**
   * "Sanremo YOU · ○ Standby", else the style, "Pourover". A method named
   * as its machine does not repeat it.
   */
  protected readonly subtitle = computed((): SublineGroup[] => {
    const { machine, machineState, styleKey } = this.facts();
    const { t } = this.words;
    const line = (piece: string) => ({ pieces: [piece], unit: '' });
    if (!machine) {
      return [line(t(styleKey))];
    }
    const name = t(`PREPARATION_DEVICE.TYPE.${machine}`);
    return [
      ...(name === this.preparation().name ? [] : [line(name)]),
      ...(machineState
        ? [
            {
              ...line(t(MACHINE_STATE_KEYS[machineState])),
              lamp: machineState === 'on',
            },
          ]
        : []),
    ];
  });

  /** The brews and the last use; nothing for a method never used. */
  protected readonly places = computed((): CardValue[] | undefined => {
    const { brews, lastAt } = this.facts();
    return brews === 0
      ? undefined
      : [
          this.words.brewsPlace(brews),
          {
            key: 'used',
            label: this.words.t('EQUIPMENT_CARD_LAST_USED'),
            shown: this.words.lastUsed(lastAt, true)?.shown ?? '',
          },
        ];
  });

  /** What only an opened card shows. */
  protected readonly extras = computed((): CardValue[] => {
    const { t } = this.words;
    const { tools, lastAt } = this.facts();
    const used = this.words.lastUsed(lastAt);
    const isShortened =
      used?.shown !== this.words.lastUsed(lastAt, true)?.shown;
    return [
      ...(tools.length > 0
        ? [
            {
              key: 'tools',
              label: t('PREPARATION_TOOLS'),
              shown: tools.join(', '),
              wide: true,
            },
          ]
        : []),
      ...(this.preparation().use_custom_parameters
        ? [
            {
              key: 'fields',
              label: t('PREPARATION_DETAIL_FIELDS'),
              shown: t('PREPARATION_CARD_OWN_FIELDS'),
            },
          ]
        : []),
      ...(used && isShortened
        ? [
            {
              key: 'used',
              label: t('LAST_USE'),
              shown: used.shown,
              spoken: used.said,
            },
          ]
        : []),
    ];
  });

  /** Said after the name, one stop per card. */
  protected readonly said = computed(() => {
    const { t } = this.words;
    const { brews, lastAt, archived } = this.facts();
    const used = this.words.lastUsed(lastAt);
    return saidAfterName([
      ...this.subtitle().map(({ pieces }) => pieces[0]),
      brews > 0 && this.words.brews(brews),
      used && t('MILL_CARD_SAY_LAST', { date: used.said }),
      archived && t('PREPARATION_LIST_IN_ARCHIVE'),
    ]);
  });
}
