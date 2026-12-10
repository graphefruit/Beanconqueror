import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';

import {
  CardAction,
  CardActionsComponent,
} from '../../../components/ui/card-actions/card-actions.component';
import { ListRowComponent } from '../../../components/ui/list-row/list-row.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { LongPressDirective } from '../../../directive/long-press.directive';
import { IMill } from '../../../interfaces/mill/iMill';
import { hasPhotos } from '../../../stores/beans/bean-rules';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { countKey } from '../../../stores/core/count-key';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import { mergedInto } from '../../../stores/mills/merge-rules';
import { millCardBar } from '../../../stores/mills/mill-action-rules';
import {
  millCardFacts,
  millIllustration,
  millLead,
  millSubline,
} from '../../../stores/mills/mill-card-rules';
import { MillStore } from '../../../stores/mills/mill.store';
import {
  preparationLastUsed,
  spokenFormats,
} from '../../../stores/preparations/preparation-card-rules';

/** A value of an opened card, as shown and, where it differs, as said. */
interface Fact {
  readonly label: string;
  readonly value: string;
  readonly heard: string | undefined;
}

/**
 * The row of a grinder (V5 T10): its photo or drawing, the name and below
 * it what it is and when it was used last. Opened, Edit · Details · "…"
 * follow, then brews, kind of scale and the last grind size; a long press
 * opens the sheet of "…" as well. Screen readers reach the sheet by "…"
 * only: a web view gives an element no named actions. The page carries out
 * the actions.
 */
@Component({
  selector: 'app-mill-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './mill-card.component.scss',
  host: { '[attr.data-mill]': 'mill().config.uuid' },
  imports: [
    ListRowComponent,
    CardActionsComponent,
    LongPressDirective,
    ThumbComponent,
  ],
  template: `
    <app-list-row
      [title]="mill().name"
      [subtitle]="subtitle()"
      [said]="said()"
      [expanded]="expanded()"
      [current]="current()"
      [panelId]="panelId()"
      (toggled)="toggled.emit()"
      (long-press)="more.emit()"
      [long-press-delay]="450"
    >
      <app-thumb bqLead [icon]="illustration()" [photo]="photo()" />
      @if (expanded()) {
        <app-card-actions
          [actions]="bar()"
          [name]="mill().name"
          [menuOpen]="menuOpen()"
          (action)="action.emit($event)"
          (more)="more.emit()"
        />
      }
      <!-- Projected content is built even where it is not shown: only on an
           open card. -->
      @if (expanded()) {
        <dl bqExtra class="bq-facts">
          @for (fact of facts(); track fact.label) {
            <div>
              <dt>{{ fact.label }}</dt>
              @if (fact.heard) {
                <dd>
                  <span aria-hidden="true">{{ fact.value }}</span><span
                    class="visually-hidden"
                    >{{ fact.heard }}</span
                  >
                </dd>
              } @else {
                <dd>{{ fact.value }}</dd>
              }
            </div>
          }
        </dl>
      }
    </app-list-row>
  `,
})
export class MillCardComponent {
  private readonly usageStore = inject(BrewUsageStore);
  private readonly millStore = inject(MillStore);
  private readonly translate = inject(TranslateService);

  public readonly mill = input.required<DeepReadonly<IMill>>();
  public readonly expanded = input(false);
  /** Beside the detail on a wide tablet: whether this grinder is shown. */
  public readonly current = input<boolean | undefined>(undefined);
  public readonly menuOpen = input(false);
  public readonly toggled = output<void>();
  /** A place of the bar: MILL_ACTION.EDIT, DETAIL or UNARCHIVE. */
  public readonly action = output<string>();
  /** "…" of an opened card, or a long press on the card. */
  public readonly more = output<void>();

  private readonly language = toSignal(
    this.translate.onLangChange.pipe(map((change) => change.lang)),
    { initialValue: this.translate.getCurrentLang() ?? 'en' },
  );

  private readonly cardFacts = computed(() => {
    const mill = this.mill();
    const uuid = mill.config.uuid;
    return millCardFacts(
      mill,
      this.usageStore.byMill().get(uuid),
      () => this.usageStore.storedBrewsOf('mill', uuid),
      this.language(),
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

  private readonly dateFormats = computed(() => ({
    date: this.t('PREPARATION_LIST_DATE'),
    withYear: this.t('PREPARATION_LIST_DATE_YEAR'),
  }));
  /** "today", "yesterday" or the date, as in every list of equipment. */
  private readonly lastUsed = computed(() =>
    preparationLastUsed(
      this.cardFacts().lastAt,
      (key) => this.t(key),
      this.dateFormats(),
    ),
  );
  /** The same with the month written out, for a screen reader. */
  private readonly lastUsedSaid = computed(() =>
    preparationLastUsed(
      this.cardFacts().lastAt,
      (key) => this.t(key),
      spokenFormats(this.dateFormats()),
    ),
  );

  /** The grinder an archived one was merged into. */
  private readonly mergedTarget = computed(() => {
    const mill = this.mill();
    return mill.finished
      ? mergedInto(this.millStore.entries(), mill.config.uuid)
      : undefined;
  });
  /** Name of the grinder an archived one was merged into; else empty. */
  private readonly merged = computed(() => this.mergedTarget()?.name ?? '');

  /** The buttons before "…": edit and details, or restore when archived. */
  protected readonly bar = computed((): CardAction[] =>
    millCardBar(this.mill(), this.mergedTarget() !== undefined).map(
      (entry) => ({
        id: entry.role,
        label: entry.translationKey,
      }),
    ),
  );

  /** "Hand grinder · 1,312 brews". */
  protected readonly subtitle = computed(() =>
    millSubline(
      this.cardFacts(),
      this.merged(),
      (key, params) => this.t(key, params),
      (brews) => this.brewsText(brews),
    ),
  );

  protected readonly facts = computed((): Fact[] => {
    const facts = this.cardFacts();
    const heard = facts.lastGrindHeard
      ? this.t(facts.lastGrindHeard.key, facts.lastGrindHeard.params)
      : undefined;
    const lastUsed = this.lastUsed();
    const lastSaid = this.lastUsedSaid();
    return [
      {
        label: this.t('MILL_SCALE_KIND'),
        value: this.t(facts.scaleKey),
        heard: undefined,
      },
      {
        label: this.t('LAST_USED_GRIND_SIZE_SETTING'),
        value: facts.lastGrind ?? '–',
        heard: heard !== facts.lastGrind ? heard : undefined,
      },
      {
        label: this.t('LAST_USE'),
        value: lastUsed ?? '–',
        heard: lastSaid !== lastUsed ? lastSaid : undefined,
      },
    ];
  });

  /** What a screen reader says after the name: the line below it in words. */
  protected readonly said = computed(() => {
    const brews = this.cardFacts().brews;
    return [
      millLead(this.cardFacts(), this.merged(), (key, params) =>
        this.t(key, params),
      ),
      brews > 0 ? this.brewsText(brews) : undefined,
      this.mill().finished ? this.t('MILL_CARD_SAY_ARCHIVED') : undefined,
    ]
      .filter((part): part is string => !!part)
      .map((part) => `, ${part}`)
      .join('');
  });

  private brewsText(brews: number): string {
    const text = countKey('PREPARATION_LIST_BREWS', brews);
    return this.t(text.key, {
      count: numberText(brews, this.language(), { max: 0 }),
    });
  }

  private t(key: string, params?: Record<string, unknown>): string {
    // Read, so a change of the language says the card anew.
    this.language();
    return this.translate.instant(key, params) as string;
  }
}
