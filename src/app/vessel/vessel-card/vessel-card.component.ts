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
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { ListRowComponent } from '../../../components/ui/list-row/list-row.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { IVessel } from '../../../interfaces/vessel/iVessel';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { isArchived } from '../../../stores/core/archive-rules';
import { DeepReadonly } from '../../../stores/core/read-only';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { VESSEL_CARD_BAR } from '../../../stores/vessels/vessel-action-rules';
import {
  preparationCounts,
  vesselGrams,
} from '../../../stores/vessels/vessel-rules';
import { cardKeys, saidAfterName } from '../../equipment/equipment-wording';
import { VesselWording } from '../vessel-wording';

/** The key of an opened card before "…": edit. */
const BAR = cardKeys(VESSEL_CARD_BAR);

/**
 * The card of a vessel: a jug, as it has no photo, the name, below it its
 * brews and the last use, and its empty weight large at the end. Opened, the
 * preparation methods it was used with and how often follow, then the row to
 * all details and Edit · "…" as the last line; a long press opens the sheet
 * of "…" as well. The page carries out the actions.
 */
@Component({
  selector: 'app-vessel-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../../equipment/equipment-card.scss',
  host: { class: 'vessel-card', '[attr.data-vessel]': 'vessel().config.uuid' },
  imports: [
    ListRowComponent,
    CardActionsComponent,
    CardValuesComponent,
    ThumbComponent,
  ],
  template: `
    <app-list-row
      leadFill
      [title]="title()"
      [subtitle]="subtitle()"
      [amount]="weight()"
      [said]="said()"
      [expanded]="expanded()"
      [current]="current()"
      [panelId]="panelId()"
      (toggled)="toggled.emit()"
      (held)="more.emit()"
    >
      <app-thumb bqLead size="edge" icon="beanconqueror-nodo-water-jug" />
      <!-- Projected content is built even where it is not shown: only on an
           open card. -->
      @if (expanded() && preparations().length > 0) {
        <app-card-values bqExtra [values]="preparations()" />
      }
      @if (expanded()) {
        <app-card-actions
          details
          [actions]="bar"
          [name]="titleSaid()"
          [menuOpen]="menuOpen()"
          (action)="action.emit($event)"
          (more)="more.emit()"
        />
      }
    </app-list-row>
  `,
})
export class VesselCardComponent {
  private readonly usageStore = inject(BrewUsageStore);
  private readonly preparationStore = inject(PreparationStore);
  private readonly words = inject(VesselWording);

  public readonly vessel = input.required<DeepReadonly<IVessel>>();
  public readonly expanded = input(false);
  /** Beside the detail on a wide tablet: whether this vessel is shown. */
  public readonly current = input<boolean | undefined>(undefined);
  public readonly menuOpen = input(false);
  public readonly toggled = output<void>();
  /** A key of an opened card: VESSEL_ACTION.DETAIL or EDIT. */
  public readonly action = output<string>();
  /** "…" of an opened card, or a long press on the card. */
  public readonly more = output<void>();

  protected readonly bar = BAR;
  private readonly isLarge = largeTextOfApp();

  private readonly usage = computed(() =>
    this.usageStore.byVessel().get(this.vessel().config.uuid),
  );
  private readonly brews = computed(() => this.usage()?.brews ?? 0);
  private readonly lastUsed = computed(() =>
    this.words.lastUsed(this.usage()?.lastBrew),
  );

  protected readonly panelId = computed(
    () => `vessel-${this.vessel().config.uuid}-actions`,
  );

  protected readonly title = computed(() => this.words.title(this.vessel()));
  protected readonly titleSaid = computed(() =>
    this.words.titleSaid(this.vessel()),
  );

  private readonly grams = computed(() => vesselGrams(this.vessel()));
  /** The empty weight; none for a vessel without one. */
  protected readonly weight = computed(() =>
    this.grams() > 0
      ? { number: this.words.weight(this.grams()), unit: 'g' }
      : undefined,
  );

  private readonly brewsText = computed(() =>
    this.brews() > 0 ? this.words.brews(this.brews()) : '',
  );
  /** "312 brews · today". */
  protected readonly subtitle = computed(() =>
    [this.brewsText(), this.lastUsed()?.shown ?? ''].filter(
      (part) => part !== '',
    ),
  );

  /** What a screen reader says after the name: the line below it in words. */
  protected readonly said = computed(() =>
    saidAfterName([
      this.grams() > 0 && this.words.gramsSaid(this.grams()),
      this.brewsText(),
      this.lastUsed()?.said,
      isArchived(this.vessel()) && this.words.t('MILL_CARD_SAY_ARCHIVED'),
    ]),
  );

  /**
   * "Methods: V60 02 (290), Kalita Wave 185 (22)" on an open card with
   * brews; its brews are counted only then.
   */
  protected readonly preparations = computed((): CardValue[] => {
    if (!this.expanded() || this.brews() === 0) {
      return [];
    }
    // At large text the count may go to the next line, or it would break inside.
    const space = this.isLarge() ? ' ' : '\u00a0';
    const counts = preparationCounts(
      this.usageStore.storedBrewsOf('vessel', this.vessel().config.uuid),
      this.preparationStore.entries(),
    );
    return counts.length === 0
      ? []
      : [
          {
            key: 'preparations',
            label: this.words.t('VESSEL.PREPARATIONS'),
            shown: counts
              .map(
                (one) => `${one.name}${space}(${this.words.number(one.brews)})`,
              )
              .join(', '),
            wide: true,
          },
        ];
  });
}
