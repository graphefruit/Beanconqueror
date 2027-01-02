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
import { ListRowComponent } from '../../../components/ui/list-row/list-row.component';
import { StandingComponent } from '../../../components/ui/standing/standing.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { MILL_ACTION } from '../../../enums/mills/millActions';
import { IMill } from '../../../interfaces/mill/iMill';
import { GrinderStandings } from '../../../services/grinder-standings';
import { hasPhotos } from '../../../stores/beans/bean-rules';
import { BeanStore } from '../../../stores/beans/bean.store';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { grindUnitOf } from '../../../stores/brews/field-view-rules';
import { DeepReadonly } from '../../../stores/core/read-only';
import { field } from '../../../stores/core/stored-entry-fields';
import { millSpeedText } from '../../../stores/core/value-text';
import { grindScaleOf } from '../../../stores/mills/grind-scale';
import { mergedInto } from '../../../stores/mills/merge-rules';
import { millCardBar } from '../../../stores/mills/mill-action-rules';
import {
  isGrindInWords,
  isLongGrind,
  millCardFacts,
  millIllustration,
  millLead,
} from '../../../stores/mills/mill-card-rules';
import { MillStore } from '../../../stores/mills/mill.store';
import {
  cardKeys,
  EquipmentWording,
  saidAfterName,
} from '../../equipment/equipment-wording';

/**
 * The card of a grinder: its photo or drawing, the name, below it what it
 * is, then at their fixed places its brews and the last grind size. Opened,
 * the kind of scale, the last use with its bean and the speed follow, and a
 * grind size in so many words that it has no place, then the row to all
 * details and Edit · (Restore when archived) · "…" as the last line; a long
 * press opens the sheet of "…" as well. Screen readers reach the sheet by
 * "…" only: a web view gives an element no named actions. The page carries
 * out the actions.
 */
@Component({
  selector: 'app-mill-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../../equipment/equipment-card.scss',
  // A grind size in words, such as "sehr fein", stays behind its label.
  styles: `
    :host {
      --bq-values-words: var(--bq-type-caption);
    }

    /* Connected or not, as quiet as the line above it. */
    app-standing,
    app-standing.on {
      --standing-lamp: calc(var(--bq-space-1) * 3.25);
      font-size: var(--bq-type-caption);
      font-weight: 400;
      line-height: 1.35;
      color: var(--bq-text-secondary);
    }

    .itself {
      margin: var(--bq-space-2) 0 0;
      color: var(--bq-text-secondary);
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
    }
  `,
  host: { '[attr.data-mill]': 'mill().config.uuid' },
  imports: [
    ListRowComponent,
    CardActionsComponent,
    CardValuesComponent,
    ThumbComponent,
    StandingComponent,
  ],
  template: `
    <app-list-row
      leadFill
      [title]="mill().name"
      [subtitle]="subtitle()"
      [said]="said()"
      [expanded]="expanded()"
      [current]="current()"
      [panelId]="panelId()"
      (toggled)="toggled.emit()"
      (held)="more.emit()"
    >
      <app-thumb bqLead size="edge" [icon]="illustration()" [photo]="photo()" />
      @if (standing(); as now) {
        <app-standing
          bqLine
          aria-hidden="true"
          [on]="now.standing === 'connected'"
          [word]="words.t(now.word)"
        />
      }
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
      @if (expanded()) {
        <app-card-values bqExtra [values]="facts()" />
      }
      @if (expanded()) {
        <app-card-actions
          details
          [actions]="bar()"
          [name]="mill().name"
          [menuOpen]="menuOpen()"
          (action)="action.emit($event)"
          (more)="more.emit()"
        />
        @if (connectsItself()) {
          <p class="itself">
            {{ words.t('MACHINE_PAGE.CONNECTS_ITSELF') }}
          </p>
        }
      }
    </app-list-row>
  `,
})
export class MillCardComponent {
  private readonly usageStore = inject(BrewUsageStore);
  private readonly millStore = inject(MillStore);
  private readonly beanStore = inject(BeanStore);
  private readonly grinders = inject(GrinderStandings);
  protected readonly words = inject(EquipmentWording);

  public readonly mill = input.required<DeepReadonly<IMill>>();
  public readonly expanded = input(false);
  /** Beside the detail on a wide tablet: whether this grinder is shown. */
  public readonly current = input<boolean | undefined>(undefined);
  public readonly menuOpen = input(false);
  public readonly toggled = output<void>();
  /** A key of an opened card: MILL_ACTION.DETAIL, EDIT, UNARCHIVE or one of its Bluetooth grinder. */
  public readonly action = output<string>();
  /** "…" of an opened card, or a long press on the card. */
  public readonly more = output<void>();

  private readonly usage = computed(() =>
    this.usageStore.byMill().get(this.mill().config.uuid),
  );
  private readonly cardFacts = computed(() => {
    const mill = this.mill();
    return millCardFacts(
      mill,
      this.usage(),
      () => this.usageStore.storedBrewsOf('mill', mill.config.uuid),
      this.words.language(),
    );
  });

  protected readonly panelId = computed(
    () => `mill-${this.mill().config.uuid}-actions`,
  );
  protected readonly photo = computed(() =>
    hasPhotos(this.mill()) ? this.mill().attachments[0] : undefined,
  );
  protected readonly illustration = computed(() =>
    millIllustration(this.cardFacts().kind),
  );

  /** The grinder an archived one was merged into. */
  private readonly into = computed(() => {
    const mill = this.mill();
    return mill.finished
      ? mergedInto(this.millStore.entries(), mill.config.uuid)
      : undefined;
  });

  private readonly offer = computed(() => this.grinders.offerOf(this.mill()));
  /** How its Bluetooth grinder stands, where it has one or its model is one. */
  protected readonly standing = computed(() =>
    this.offer().isTold ? this.grinders.of(this.mill()) : undefined,
  );
  /** Outside of a brew it hardly ever is connected, so nothing is missing then. */
  protected readonly connectsItself = computed(
    () => this.offer().key === MILL_ACTION.RECONNECT_GRINDER,
  );

  /** The keys before "…": edit, then connecting or restoring. */
  protected readonly bar = computed(() =>
    cardKeys(
      millCardBar(this.mill(), this.into() !== undefined, this.offer().key),
      MILL_ACTION.RECONNECT_GRINDER,
    ),
  );

  /** "Hand grinder", "installed: SSP". */
  private readonly lead = computed(() =>
    millLead(this.cardFacts(), this.into()?.name ?? '', (key, params) =>
      this.words.t(key, params),
    ),
  );
  protected readonly subtitle = computed(() => {
    const lead = this.lead();
    return lead ? [lead] : [];
  });

  /** The last grind size, unless it is a text too long for its place. */
  private readonly shortGrind = computed(() => {
    const { lastGrind } = this.cardFacts();
    return lastGrind && !isLongGrind(lastGrind) ? lastGrind : '';
  });

  /** The brews and the last grind size; nothing for a grinder without both. */
  protected readonly places = computed((): CardValue[] | undefined => {
    const { brews, lastGrindHeard } = this.cardFacts();
    const grind = this.shortGrind();
    if (brews === 0 && !grind) {
      return undefined;
    }
    const unit =
      lastGrindHeard &&
      grindUnitOf(grind, {
        t: this.words.t,
        grindScale: grindScaleOf(this.mill()),
      });
    return [
      this.words.brewsPlace(brews),
      {
        key: 'grind',
        label: this.words.t('MILL_CARD_GRIND'),
        shown: grind,
        figure:
          unit || !isGrindInWords(grind)
            ? { number: grind, unit: unit ?? '' }
            : undefined,
      },
    ];
  });

  /** What only an opened card shows, each where it is known. */
  protected readonly facts = computed((): CardValue[] => {
    const { t, language } = this.words;
    const { scaleKey, lastAt, lastSpeed, lastGrind } = this.cardFacts();
    const used = this.words.lastUsed(lastAt);
    const speed = millSpeedText(lastSpeed ?? 0, language(), t);
    const bean = this.lastBean();
    return [
      { key: 'scale', label: t('MILL_SCALE_KIND'), shown: t(scaleKey) },
      ...(used
        ? [
            {
              key: 'used',
              label: t('LAST_USE'),
              shown: used.shown,
              spoken: used.said,
            },
          ]
        : []),
      ...(bean
        ? [
            {
              key: 'bean',
              label: t('MILL_CARD_LAST_BEAN'),
              shown: bean,
              wide: true,
            },
          ]
        : []),
      ...(speed ? [{ key: 'speed', label: t('MILL_SPEED'), ...speed }] : []),
      ...(lastGrind && !this.shortGrind()
        ? [
            {
              key: 'grind',
              label: t('LAST_USED_GRIND_SIZE_SETTING'),
              shown: lastGrind,
              wide: true,
            },
          ]
        : []),
    ];
  });

  /** The bean of the last brew, also an archived one; undefined for one deleted. */
  private lastBean(): string | undefined {
    const brew = this.usage()?.lastBrew;
    return brew
      ? this.beanStore.byUuid().get(field(brew, 'bean', '') as string)?.name
      : undefined;
  }

  /** What a screen reader says after the name: the line below it and the places in words. */
  protected readonly said = computed(() => {
    const { brews, lastGrindHeard: heard } = this.cardFacts();
    const { t } = this.words;
    const grind = this.shortGrind();
    const standing = this.standing();
    return saidAfterName([
      standing && t(standing.word),
      this.lead(),
      brews > 0 && this.words.brews(brews),
      grind &&
        t('MILL_CARD_LAST_GRIND_SCREEN_READER', {
          grindSize: heard ? t(heard.key, heard.params) : grind,
        }),
      this.mill().finished && t('MILL_CARD_SAY_ARCHIVED'),
    ]);
  });
}
