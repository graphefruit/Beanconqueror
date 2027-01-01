import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import { CardActionsComponent } from '../../../../components/ui/card-actions/card-actions.component';
import {
  CardValue,
  CardValuesComponent,
} from '../../../../components/ui/card-values/card-values.component';
import { ListRowComponent } from '../../../../components/ui/list-row/list-row.component';
import { ThumbComponent } from '../../../../components/ui/thumb/thumb.component';
import { IWater } from '../../../../interfaces/water/iWater';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { listPicture } from '../../../../stores/core/list-picture';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { waterCardBar } from '../../../../stores/waters/water-action-rules';
import {
  WATER_FIELD_LABELS,
  waterAmount,
  waterCardValues,
  WaterField,
  waterPartText,
  waterSubline,
} from '../../../../stores/waters/water-card-rules';
import { waterPicture } from '../../../../stores/waters/water-rules';
import { cardKeys, saidAfterName } from '../../../equipment/equipment-wording';
import { WaterWording } from '../water-wording';

/**
 * The card of a water: its photo or the picture of its type, the name, below
 * it its brews, then at their fixed places hardness and alkalinity. Opened,
 * dissolved solids, minerals and the last use follow, then the row to all
 * details and Edit · (Restore when archived) · "…" as the last line; a long
 * press opens the sheet of "…" as well. Screen readers reach the sheet by
 * "…" only: a web view gives an element no named actions. The page carries
 * out the actions.
 */
@Component({
  selector: 'app-water-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../../../equipment/equipment-card.scss',
  host: { class: 'water-card', '[attr.data-water]': 'water().config.uuid' },
  imports: [
    ListRowComponent,
    CardActionsComponent,
    CardValuesComponent,
    ThumbComponent,
  ],
  template: `
    <app-list-row
      leadFill
      [title]="water().name"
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
        [icon]="picture().icon"
        [image]="picture().image"
        [photo]="picture().photo"
      />
      @if (places(); as values) {
        <app-card-values
          bqValues
          [places]="2"
          labels="brief"
          [values]="values"
        />
      }
      <!-- Projected content is built even where it is not shown: only on an
           open card. -->
      @if (expanded() && facts().length > 0) {
        <app-card-values bqExtra [values]="facts()" />
      }
      @if (expanded()) {
        <app-card-actions
          details
          [actions]="bar()"
          [name]="water().name"
          [menuOpen]="menuOpen()"
          (action)="action.emit($event)"
          (more)="more.emit()"
        />
      }
    </app-list-row>
  `,
})
export class WaterCardComponent {
  private readonly usageStore = inject(BrewUsageStore);
  private readonly words = inject(WaterWording);

  public readonly water = input.required<DeepReadonly<IWater>>();
  public readonly expanded = input(false);
  /** Beside the detail on a wide tablet: whether this water is shown. */
  public readonly current = input<boolean | undefined>(undefined);
  public readonly menuOpen = input(false);
  public readonly toggled = output<void>();
  /** A key of an opened card: WATER_ACTION.DETAIL, EDIT or UNARCHIVE. */
  public readonly action = output<string>();
  /** "…" of an opened card, or a long press on the card. */
  public readonly more = output<void>();

  /** The keys before "…": edit, then restoring. */
  protected readonly bar = computed(() => cardKeys(waterCardBar(this.water())));

  private readonly usage = computed(() =>
    this.usageStore.byWater().get(this.water().config.uuid),
  );
  private readonly brews = computed(() => this.usage()?.brews ?? 0);

  /** Its photo, else the picture of its profile, over the drawing of water. */
  protected readonly picture = computed(() =>
    listPicture(waterPicture(this.water().type), this.water()),
  );

  protected readonly panelId = computed(
    () => `water-${this.water().config.uuid}-actions`,
  );

  /** "13 brews". */
  protected readonly subtitle = computed(() =>
    this.brews() > 0 ? [this.words.brews(this.brews())] : [],
  );

  /** Hardness and alkalinity; nothing for a water without both. */
  protected readonly places = computed((): CardValue[] | undefined => {
    const places = [
      this.place('general_hardness', 'WATER_GH_SHORT'),
      this.place('total_alkalinity', 'WATER_KH_SHORT'),
    ];
    return places.some((place) => place.shown) ? places : undefined;
  });

  private place(field: WaterField, label: string): CardValue {
    const amount = waterAmount(this.water(), field);
    const number = amount ? this.words.number(amount.value) : '';
    return {
      key: field,
      label: this.words.t(label),
      shown: number,
      figure: {
        number,
        unit: amount?.unit ? this.words.unit(amount.unit) : '',
      },
    };
  }

  protected readonly facts = computed((): CardValue[] => {
    const facts = waterCardValues(this.water()).map(({ field, amount }) => ({
      key: field,
      label: this.words.t(WATER_FIELD_LABELS[field]),
      shown: this.words.amount(amount),
      spoken: this.words.amountSaid(amount),
      figure: {
        number: this.words.number(amount.value),
        unit: amount.unit ? this.words.unit(amount.unit) : '',
      },
    }));
    const last = this.words.lastUsed(this.usage()?.lastBrew);
    return last
      ? [
          ...facts,
          {
            key: 'used',
            label: this.words.t('LAST_USE'),
            shown: last.shown,
            spoken: last.said,
          },
        ]
      : facts;
  });

  /** What a screen reader says after the name: the line below it and the places in words. */
  protected readonly said = computed(() =>
    saidAfterName([
      ...this.subtitle(),
      ...waterSubline(this.water(), 0, this.words.said()).map(waterPartText),
      this.water().finished && this.words.t('MILL_CARD_SAY_ARCHIVED'),
    ]),
  );
}
