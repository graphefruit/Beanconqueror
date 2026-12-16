import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  Signal,
  signal,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { CellGridComponent } from '../../../components/ui/cell-grid/cell-grid.component';
import { CellComponent } from '../../../components/ui/cell/cell.component';
import { ChoiceOption } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { FieldRowComponent } from '../../../components/ui/field-row/field-row.component';
import { MoreRowComponent } from '../../../components/ui/more-row/more-row.component';
import { SegmentComponent } from '../../../components/ui/segment/segment.component';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import { IBeanParameter } from '../../../interfaces/parameter/iBeanParameter';
import { Suggest } from '../../../interfaces/suggestion/iSuggestion';
import { suggestionCountAnnouncer } from '../../../services/a11y/suggestion-count';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { UIAlert } from '../../../services/uiAlert';
import { UIToast } from '../../../services/uiToast';
import { BEAN_VARIETY_FIELDS } from '../../../stores/beans/bean-field-rows-rules';
import {
  cellNumberText,
  originLayout,
} from '../../../stores/beans/bean-form-layout-rules';
import { isBlendMix } from '../../../stores/beans/bean-form-rules';
import {
  addedOrigin,
  mixChange,
  offerBlendText,
  originRemoveQuestion,
  originSharesText,
  originSummary,
} from '../../../stores/beans/bean-origin-rules';
import { storedText } from '../../../stores/beans/bean-page-rules';
import { BeanStore } from '../../../stores/beans/bean.store';
import {
  knownOriginValues,
  originPool,
  originSuggestions,
  ownOriginValues,
} from '../../../stores/beans/origin-suggestion-rules';
import { AppClock } from '../../../stores/core/app-clock';
import { positiveDecimal } from '../../../stores/core/number-text';
import { Translate } from '../../../stores/core/translate';
import { GreenBeanStore } from '../../../stores/green-beans/green-bean.store';

export type OriginKey = keyof IBeanInformation;

const NUMBERS: readonly OriginKey[] = [
  'percentage',
  'purchasing_price',
  'fob_price',
];

/** The fields that suggest values; the variety holds a list of them. */
const SUGGESTED: readonly OriginKey[] = [
  'country',
  'region',
  'variety',
  'processing',
  'harvest_time',
  'farm',
  'farmer',
  'certification',
];

const LABELS = new Map<OriginKey, string>(
  BEAN_VARIETY_FIELDS.map(([key, label]) => [key, label]),
);

export const MIX_OPTIONS: readonly ChoiceOption<string>[] = [
  { value: 'SINGLE_ORIGIN', label: 'BEAN_MIX_SINGLE_ORIGIN' },
  { value: 'BLEND', label: 'BEAN_MIX_BLEND' },
];

/** A cell of an origin, all it shows worked out. */
export interface OriginCell {
  readonly key: OriginKey;
  readonly label: string;
  readonly value: string;
  readonly kind: 'decimal' | 'text';
  readonly unit: string;
  readonly recognised: boolean;
}

interface OriginView {
  readonly index: number;
  readonly id: string;
  /** "Origin 2", or the share of a closed origin of a blend. */
  readonly head: string;
  readonly summary: string;
  readonly open: boolean;
  readonly share: OriginCell | undefined;
  readonly grid: readonly OriginCell[];
  readonly moreCount: number;
  readonly moreOpen: boolean;
}

let nextId = 0;

/**
 * The origins of a bean or green bean on its page: the mix as a segment,
 * one origin as a grid, a blend as a row per origin with its share. No
 * choice drops an origin with values without asking; removing one can be
 * undone. Country, region, variety and processing suggest values.
 */
@Component({
  selector: 'app-bean-origins',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    CellComponent,
    CellGridComponent,
    FieldRowComponent,
    MoreRowComponent,
    SegmentComponent,
  ],
  styleUrl: './bean-origins.component.scss',
  templateUrl: './bean-origins.component.html',
})
export class BeanOriginsComponent {
  private readonly uiAlert = inject(UIAlert);
  private readonly uiToast = inject(UIToast);
  private readonly beans = inject(BeanStore);
  private readonly greenBeans = inject(GreenBeanStore);
  private readonly clock = inject(AppClock);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly text = appText();
  private readonly language = appLanguage();
  private readonly t: Translate = (key, params) =>
    this.text(key, params as Record<string, unknown>);
  protected readonly announceCount = suggestionCountAnnouncer();

  public readonly origins = input.required<readonly IBeanInformation[]>();
  /** The mix of a bean; a green bean has none. */
  public readonly mix = input<string | undefined>(undefined);
  public readonly green = input(false);
  public readonly set = input.required<Readonly<IBeanParameter>>();
  /** The fields an import filled in, `origin.<field>` of the first origin. */
  public readonly recognised = input<ReadonlySet<string>>(new Set());
  /**
   * What is shown: all of it, only the mix or only the origins, or only the
   * fields `fields` of each origin (from "More fields").
   */
  public readonly part = input<'all' | 'mix' | 'origins' | 'fields'>('all');
  public readonly fields = input<readonly OriginKey[]>([]);
  public readonly originsChange = output<IBeanInformation[]>();
  public readonly mixChange = output<string>();

  protected readonly uid = `bean-origins-${nextId++}`;
  protected readonly mixOptions = MIX_OPTIONS;
  /** The origins of a blend that are open; a single origin is always. */
  /** Chosen by a tap; until then several origins show as rows, one stays open. */
  private readonly chosenOpen = signal<ReadonlySet<number> | null>(null);
  private readonly opened = computed(
    () => this.chosenOpen() ?? new Set(this.origins().length > 1 ? [] : [0]),
  );
  private readonly detailsOpened = signal<ReadonlySet<number>>(new Set());
  /** What was typed into a number, until it is a number to show again. */
  private readonly typed = signal<ReadonlyMap<string, string>>(new Map());

  protected readonly blend = computed(() => isBlendMix(this.mix()));
  /** Several origins are listed one by one; a blend always. */
  protected readonly listed = computed(
    () => this.blend() || this.origins().length > 1,
  );
  protected readonly mixValue = computed(() => {
    const mix = this.mix();
    return this.blend() ? 'BLEND' : mix === 'SINGLE_ORIGIN' ? mix : null;
  });
  /** The segment shows the mix again where the question was declined. */
  protected readonly shownMix = linkedSignal(() => this.mixValue());
  protected readonly mixUnknown = computed(
    () => !this.green() && this.mixValue() === null,
  );
  protected readonly offerBlend = computed(() =>
    offerBlendText(this.mix(), this.origins(), this.language(), this.t),
  );
  protected readonly shares = computed(() =>
    originSharesText(this.mix(), this.origins(), this.language(), this.t),
  );
  protected readonly withMix = computed(
    () => !this.green() && ['all', 'mix'].includes(this.part()),
  );
  protected readonly withOrigins = computed(() =>
    ['all', 'origins'].includes(this.part()),
  );
  /** The fields from "More fields", per origin, named by it where several. */
  protected readonly fieldCells = computed(() => {
    const several = this.origins().length > 1;
    return this.part() !== 'fields'
      ? []
      : this.origins().map((origin, index) => ({
          index,
          cells: this.fields().map((key) => {
            const cell = this.cell(origin, index, key);
            return several
              ? {
                  ...cell,
                  label: `${this.text('BEAN_PAGE_ORIGIN_N', { n: index + 1 })} · ${this.text(cell.label)}`,
                }
              : cell;
          }),
        }));
  });
  protected readonly views = computed(() =>
    this.origins().map((origin, index) => this.view(origin, index)),
  );

  private readonly pools = new Map(
    SUGGESTED.map((field) => [field, this.poolOf(field)] as const),
  );
  /** One function per field, so a field keeps its suggestions while typing. */
  protected readonly suggest: Readonly<Partial<Record<OriginKey, Suggest>>> =
    Object.fromEntries(
      SUGGESTED.map((field) => [
        field,
        (text: string, limit: number) =>
          originSuggestions(
            this.pools.get(field)(),
            text,
            limit,
            field === 'variety',
          ),
      ]),
    );

  /** The own and known values of a field, prepared once per language and data. */
  private poolOf(field: OriginKey): Signal<ReturnType<typeof originPool>> {
    const entries = computed(() => [
      ...this.beans.entries(),
      ...this.greenBeans.entries(),
    ]);
    const year = computed(() => new Date(this.clock.today()).getFullYear());
    return computed(() =>
      originPool(
        ownOriginValues(entries(), field),
        knownOriginValues(field, {
          language: this.language(),
          year: year(),
          text: (key) => this.text(key),
        }),
      ),
    );
  }

  private view(origin: IBeanInformation, index: number): OriginView {
    const layout = originLayout(
      this.set(),
      origin ?? {},
      this.blend(),
      this.green(),
    );
    const moreOpen = this.detailsOpened().has(index);
    const grid = moreOpen ? [...layout.grid, ...layout.more] : layout.grid;
    const share = layout.share
      ? this.cell(origin, index, 'percentage')
      : undefined;
    const open = !this.listed() || this.opened().has(index);
    return {
      index,
      id: `${this.uid}-${index}`,
      head:
        open || !this.blend()
          ? this.text('BEAN_PAGE_ORIGIN_N', { n: index + 1 })
          : share?.value
            ? `${share.value} %`
            : '– %',
      summary: originSummary(origin ?? {}),
      open,
      share,
      grid: grid.map((key) => this.cell(origin, index, key)),
      moreCount: layout.more.length,
      moreOpen,
    };
  }

  private cell(
    origin: IBeanInformation | undefined,
    index: number,
    key: OriginKey,
  ): OriginCell {
    const number = NUMBERS.includes(key);
    const stored: unknown = origin?.[key];
    const typed = this.typed().get(`${index}.${key}`);
    return {
      key,
      label: LABELS.get(key) ?? key,
      value:
        typed ??
        (number ? cellNumberText(stored, this.language()) : storedText(stored)),
      kind: number ? 'decimal' : 'text',
      unit: key === 'percentage' ? '%' : '',
      recognised: index === 0 && this.recognised().has(`origin.${key}`),
    };
  }

  protected setValue(index: number, key: OriginKey, text: string): void {
    const number = NUMBERS.includes(key);
    if (number) {
      this.typed.update((typed) => new Map(typed).set(`${index}.${key}`, text));
    }
    const origins = [...this.origins()];
    origins[index] = {
      ...(origins[index] ?? ({} as IBeanInformation)),
      [key]: number ? positiveDecimal(text) : text,
    };
    this.originsChange.emit(origins);
  }

  protected toggle(index: number): void {
    this.chosenOpen.set(toggled(this.opened(), index));
  }

  protected toggleDetails(index: number): void {
    this.detailsOpened.update((opened) => toggled(opened, index));
  }

  /**
   * A new mix; where it would drop an origin with values, only after the
   * question "Remove 1 origin?" names it.
   */
  protected async chooseMix(mix: string | null): Promise<void> {
    const next = mix ?? 'UNKNOWN';
    const change = mixChange(next, this.origins());
    if (change.kind === 'confirm') {
      const { question, names } = originRemoveQuestion(
        change.removed,
        this.language(),
        this.t,
      );
      // Translated as keys: the question and names are texts already.
      const answer = await this.uiAlert.showConfirmWithYesNoTranslation(
        names.join('\n'),
        question,
        'BEAN_PAGE_ORIGIN_REMOVE',
        'CANCEL',
        true,
      );
      if (answer !== 'YES') {
        this.shownMix.set(this.mixValue());
        return;
      }
    }
    this.typed.set(new Map());
    this.chosenOpen.set(null);
    this.mixChange.emit(next);
    this.originsChange.emit([...change.origins]);
  }

  protected copy(index: number): void {
    const origins = [...this.origins()];
    origins.splice(index + 1, 0, structuredClone(origins[index]));
    this.typed.set(new Map());
    this.chosenOpen.set(new Set([index + 1]));
    this.originsChange.emit(origins);
    this.focus(`#${this.uid}-${index + 1}-head`);
  }

  protected add(): void {
    const origins = [...this.origins(), addedOrigin(this.origins())];
    this.chosenOpen.set(new Set([origins.length - 1]));
    this.originsChange.emit(origins);
    this.focus(`#${this.uid}-${origins.length - 1}-head`);
  }

  /** Removes an origin at once; "Undo" brings it back while nothing else changed. */
  protected async remove(index: number): Promise<void> {
    const before = this.origins();
    const origins = before.filter((_, at) => at !== index);
    this.typed.set(new Map());
    this.chosenOpen.set(new Set());
    this.originsChange.emit(origins);
    this.focus(
      origins.length > index
        ? `#${this.uid}-${index}-head`
        : `#${this.uid}-add`,
    );
    const undone = await this.uiToast.showUndoToast(
      'BEAN_PAGE_ORIGIN_REMOVED',
      undefined,
      { until: this.destroyRef },
    );
    if (undone && this.origins() === origins) {
      this.originsChange.emit([...before]);
      this.uiToast.announceUndone();
    }
  }

  private focus(selector: string): void {
    afterNextRender(
      () =>
        this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(),
      { injector: this.injector },
    );
  }
}

function toggled(set: ReadonlySet<number>, index: number): Set<number> {
  const next = new Set(set);
  if (!next.delete(index)) {
    next.add(index);
  }
  return next;
}
