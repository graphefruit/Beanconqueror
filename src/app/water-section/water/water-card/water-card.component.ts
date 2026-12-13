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
} from '../../../../components/ui/card-actions/card-actions.component';
import { ListRowComponent } from '../../../../components/ui/list-row/list-row.component';
import { ThumbComponent } from '../../../../components/ui/thumb/thumb.component';
import { LongPressDirective } from '../../../../directive/long-press.directive';
import { IWater } from '../../../../interfaces/water/iWater';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { listPicture } from '../../../../stores/core/list-picture';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { waterCardBar } from '../../../../stores/waters/water-action-rules';
import {
  WATER_FIELD_LABELS,
  waterCardValues,
  waterPartText,
  waterSubline,
} from '../../../../stores/waters/water-card-rules';
import { waterPicture } from '../../../../stores/waters/water-rules';
import { WaterWording } from '../water-wording';

/** A value of an opened card, as shown and as said. */
interface Fact {
  readonly label: string;
  readonly value: string;
  readonly heard: string;
}

/**
 * The row of a water (V5 T1, T10): its photo or the picture of its type
 * (V5-12 b), the name and below
 * it hardness, alkalinity and its brews ("GH 150 · KH 125 ppm · 13 brews").
 * Opened, Edit · Details · "…" follow (Restore in place of Details when
 * archived), then dissolved solids, calcium,
 * magnesium and the last use; a long press opens the sheet of "…" as well.
 * Screen readers reach the sheet by "…" only: a web view gives an element no
 * named actions. The page carries out the actions.
 */
@Component({
  selector: 'app-water-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'water-card', '[attr.data-water]': 'water().config.uuid' },
  imports: [
    ListRowComponent,
    CardActionsComponent,
    LongPressDirective,
    ThumbComponent,
  ],
  styles: ':host { display: block; }',
  template: `
    <app-list-row
      [title]="water().name"
      [subtitle]="subtitle()"
      [said]="said()"
      [expanded]="expanded()"
      [current]="current()"
      [panelId]="panelId()"
      (toggled)="toggled.emit()"
      (long-press)="more.emit()"
      [long-press-delay]="450"
    >
      <app-thumb
        bqLead
        [icon]="picture().icon"
        [image]="picture().image"
        [photo]="picture().photo"
      />
      @if (expanded()) {
        <app-card-actions
          [actions]="bar()"
          [name]="water().name"
          [menuOpen]="menuOpen()"
          (action)="action.emit($event)"
          (more)="more.emit()"
        />
      }
      <!-- Projected content is built even where it is not shown: only on an
           open card. -->
      @if (expanded() && facts().length > 0) {
        <dl bqExtra class="bq-facts">
          @for (fact of facts(); track fact.label) {
            <div>
              <dt>{{ fact.label }}</dt>
              <dd>
                <span aria-hidden="true">{{ fact.value }}</span><span
                  class="visually-hidden"
                  >{{ fact.heard }}</span
                >
              </dd>
            </div>
          }
        </dl>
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
  /** A place of the bar: WATER_ACTION.EDIT, DETAIL or UNARCHIVE. */
  public readonly action = output<string>();
  /** "…" of an opened card, or a long press on the card. */
  public readonly more = output<void>();

  /** The buttons before "…": edit and details, or restore when archived. */
  protected readonly bar = computed((): CardAction[] =>
    waterCardBar(this.water()).map((entry) => ({
      id: entry.role,
      label: entry.translationKey,
    })),
  );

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

  /** "GH 150 · KH 125 ppm · 13 brews". */
  protected readonly subtitle = computed(() =>
    waterSubline(this.water(), this.brews(), this.words.shown()),
  );

  private readonly lastUsed = computed(() =>
    this.words.lastUsed(this.usage()?.lastBrew),
  );

  protected readonly facts = computed((): Fact[] => {
    const facts = waterCardValues(this.water()).map(({ field, amount }) => ({
      label: this.words.t(WATER_FIELD_LABELS[field]),
      value: this.words.amount(amount),
      heard: this.words.amountSaid(amount),
    }));
    const last = this.lastUsed();
    return last
      ? [
          ...facts,
          {
            label: this.words.t('LAST_USE'),
            value: last.shown,
            heard: last.said,
          },
        ]
      : facts;
  });

  /** What a screen reader says after the name: the line below it in words. */
  protected readonly said = computed(() =>
    [
      ...waterSubline(this.water(), this.brews(), this.words.said()).map(
        waterPartText,
      ),
      this.water().finished ? this.words.t('MILL_CARD_SAY_ARCHIVED') : '',
    ]
      .filter((part) => part !== '')
      .map((part) => `, ${part}`)
      .join(''),
  );
}
