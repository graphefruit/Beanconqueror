import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import moment from 'moment';

import {
  CardAction,
  CardActionsComponent,
} from '../../../components/ui/card-actions/card-actions.component';
import { ListRowComponent } from '../../../components/ui/list-row/list-row.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { AppClock } from '../../../stores/core/app-clock';
import { countKey } from '../../../stores/core/count-key';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import { preparationBar } from '../../../stores/preparations/preparation-action-rules';
import {
  preparationCardFacts,
  preparationLastUsed,
  spokenFormats,
  spokenName,
} from '../../../stores/preparations/preparation-card-rules';
import { PreparationMenu } from '../preparation-menu';

const MACHINE_STATE_KEYS = {
  on: 'PREPARATION_LIST_MACHINE_ON',
  standby: 'PREPARATION_LIST_MACHINE_STANDBY',
  offline: 'PREPARATION_LIST_MACHINE_OFFLINE',
} as const;

/**
 * The card of a method: its picture, name and in one line its style,
 * or its machine with the state the menu learned, its brews and last use.
 * Opened, its tools follow, then Edit · Brew (Barista, Restore) · "…" as
 * the last line. A long press opens the sheet of "…" as well. Screen readers
 * reach the sheet by "…" only: a web view gives an element no named actions.
 * The page carries out the actions.
 */
@Component({
  selector: 'app-preparation-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './preparation-card.component.scss',
  host: {
    '[attr.data-preparation]': 'preparation().config.uuid',
    '[class.lifted]': 'menuOpen()',
  },
  imports: [ListRowComponent, CardActionsComponent, ThumbComponent],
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
      <!-- The list row shows it only on an open card. -->
      @if (tools()) {
        <p bqExtra class="tools">{{ tools() }}</p>
      }
      @if (expanded()) {
        <app-card-actions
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
  private readonly today = inject(AppClock).today;
  /** What the menu learned of the machines. */
  private readonly powers = inject(PreparationMenu).powers;

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  public readonly expanded = input(false);
  public readonly menuOpen = input(false);
  /** Beside the detail on a wide tablet: the head chooses, the shown one is current. */
  public readonly current = input<boolean | undefined>(undefined);
  public readonly toggled = output<void>();
  /** A button of an opened card: its role. */
  public readonly action = output<string>();
  /** "…" of an opened card, or a long press on the card. */
  public readonly more = output<void>();

  private readonly language = appLanguage();
  private readonly t = appText();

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

  protected readonly bar = computed((): CardAction[] =>
    preparationBar(this.preparation()).map((entry) => ({
      id: entry.role,
      label: entry.translationKey,
    })),
  );

  /** "Sanremo YOU · Standby", else the style: "Pourover". */
  private readonly lead = computed((): string[] => {
    const facts = this.facts();
    if (!facts.machine) {
      return [this.t(facts.styleKey)];
    }
    const machine = this.t(`PREPARATION_DEVICE.TYPE.${facts.machine}`);
    return facts.machineState
      ? [machine, this.t(MACHINE_STATE_KEYS[facts.machineState])]
      : [machine];
  });

  private readonly dateFormats = computed(() => ({
    date: this.t('PREPARATION_LIST_DATE'),
    withYear: this.t('PREPARATION_LIST_DATE_YEAR'),
  }));
  private readonly lastUsed = computed(() =>
    preparationLastUsed(
      this.facts().lastAt,
      (key) => this.t(key),
      this.dateFormats(),
      moment(this.today()),
    ),
  );
  /** The same with the month written out, for a screen reader. */
  private readonly lastUsedSaid = computed(() =>
    preparationLastUsed(
      this.facts().lastAt,
      (key) => this.t(key),
      spokenFormats(this.dateFormats()),
      moment(this.today()),
    ),
  );

  /** "412 brews", nothing without one. */
  private readonly brews = computed(() => {
    const brews = this.facts().brews;
    if (brews === 0) {
      return undefined;
    }
    const text = countKey('PREPARATION_LIST_BREWS', brews, this.language());
    return this.t(text.key, {
      count: numberText(brews, this.language(), { max: 0 }),
    });
  });

  /**
   * One line beside the tile: "Pourover · 412 brews · today"; the
   * list row breaks it only between whole parts.
   */
  protected readonly subtitle = computed((): string[] =>
    [...this.lead(), this.brews(), this.lastUsed()].filter(
      (part): part is string => !!part,
    ),
  );

  protected readonly tools = computed(() => {
    const tools = this.facts().tools;
    return tools.length > 0
      ? this.t('PREPARATION_LIST_TOOLS', { tools: tools.join(', ') })
      : '';
  });

  /** Said after the name, one stop per card. */
  protected readonly said = computed(() => {
    const name = spokenName([
      ...this.lead(),
      this.brews(),
      this.lastUsedSaid(),
      this.facts().archived ? this.t('PREPARATION_LIST_IN_ARCHIVE') : undefined,
    ]);
    return name ? `, ${name}` : '';
  });
}
