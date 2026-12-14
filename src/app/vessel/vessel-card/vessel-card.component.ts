import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import {
  CardAction,
  CardActionsComponent,
} from '../../../components/ui/card-actions/card-actions.component';
import { ListRowComponent } from '../../../components/ui/list-row/list-row.component';
import { LongPressDirective } from '../../../directive/long-press.directive';
import { IVessel } from '../../../interfaces/vessel/iVessel';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { isArchived } from '../../../stores/core/archive-rules';
import { DeepReadonly } from '../../../stores/core/read-only';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { VESSEL_CARD_BAR } from '../../../stores/vessels/vessel-action-rules';
import {
  preparationCounts,
  vesselSubline,
} from '../../../stores/vessels/vessel-rules';
import { VesselWording } from '../vessel-wording';

/** The buttons of an opened card before "…": edit and details. */
const BAR: readonly CardAction[] = VESSEL_CARD_BAR.map((entry) => ({
  id: entry.role,
  label: entry.translationKey,
}));

/**
 * The row of a vessel (V5 T13), without a tile like a water: the name and
 * below it the empty weight, its brews and the last use ("238 g · 312 brews
 * · today"). Opened, Edit · Details · "…" follow, then the preparation
 * methods it was used with and how often; a long press opens the sheet of
 * "…" as well. The page carries out the actions.
 */
@Component({
  selector: 'app-vessel-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'vessel-card', '[attr.data-vessel]': 'vessel().config.uuid' },
  imports: [ListRowComponent, CardActionsComponent, LongPressDirective],
  styles: ':host { display: block; }',
  template: `
    <app-list-row
      [title]="title()"
      [subtitle]="subtitle()"
      [said]="said()"
      [expanded]="expanded()"
      [current]="current()"
      [panelId]="panelId()"
      (toggled)="toggled.emit()"
      (long-press)="more.emit()"
      [long-press-delay]="450"
    >
      @if (expanded()) {
        <app-card-actions
          [actions]="bar"
          [name]="title()"
          [menuOpen]="menuOpen()"
          (action)="action.emit($event)"
          (more)="more.emit()"
        />
      }
      <!-- Projected content is built even where it is not shown: only on an
           open card. -->
      @if (preparations(); as line) {
        <dl bqExtra class="bq-facts">
          <div>
            <dt>{{ line.label }}</dt>
            <dd>{{ line.value }}</dd>
          </div>
        </dl>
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
  /** A place of the bar: VESSEL_ACTION.EDIT or DETAIL. */
  public readonly action = output<string>();
  /** "…" of an opened card, or a long press on the card. */
  public readonly more = output<void>();

  protected readonly bar = BAR;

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

  /** The name, or the weight of a vessel named by it (vesselLabel). */
  protected readonly title = computed(
    () => this.words.label(this.vessel()).name,
  );

  /** "238 g · 312 brews · today". */
  protected readonly subtitle = computed(() =>
    vesselSubline(
      this.vessel(),
      this.brews(),
      this.lastUsed()?.shown,
      this.words.shownWords(),
    ),
  );

  /** What a screen reader says after the name: the line below it in words. */
  protected readonly said = computed(() =>
    [
      ...vesselSubline(
        this.vessel(),
        this.brews(),
        this.lastUsed()?.said,
        this.words.saidWords(),
      ),
      isArchived(this.vessel()) ? this.words.t('MILL_CARD_SAY_ARCHIVED') : '',
    ]
      .filter((part) => part !== '')
      .map((part) => `, ${part}`)
      .join(''),
  );

  /**
   * "Methods: V60 02 (290), Kalita Wave 185 (22)" on an open card with
   * brews; its brews are counted only then.
   */
  protected readonly preparations = computed(() => {
    if (!this.expanded() || this.brews() === 0) {
      return undefined;
    }
    const counts = preparationCounts(
      this.usageStore.storedBrewsOf('vessel', this.vessel().config.uuid),
      this.preparationStore.entries(),
    );
    return counts.length === 0
      ? undefined
      : {
          label: this.words.t('VESSEL.PREPARATIONS'),
          value: counts
            .map((one) => `${one.name}\u00a0(${this.words.number(one.brews)})`)
            .join(', '),
        };
  });
}
