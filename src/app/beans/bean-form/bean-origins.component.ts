import {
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
  signal,
} from '@angular/core';

import { ModalController } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { CellGridComponent } from '../../../components/ui/cell-grid/cell-grid.component';
import { CellComponent } from '../../../components/ui/cell/cell.component';
import { ChoiceOption } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { FieldRowComponent } from '../../../components/ui/field-row/field-row.component';
import { MoreRowComponent } from '../../../components/ui/more-row/more-row.component';
import { PiecesComponent } from '../../../components/ui/pieces/pieces.component';
import { QuestionSheetComponent } from '../../../components/ui/question-sheet/question-sheet.component';
import { SegmentComponent } from '../../../components/ui/segment/segment.component';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import { IBeanParameter } from '../../../interfaces/parameter/iBeanParameter';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { suggestionCountAnnouncer } from '../../../services/a11y/suggestion-count';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIToast } from '../../../services/uiToast';
import { BEAN_VARIETY_FIELDS } from '../../../stores/beans/bean-field-rows-rules';
import {
  cellNumberText,
  moneyCellText,
  originLayout,
  OriginLayout,
} from '../../../stores/beans/bean-form-layout-rules';
import { isBlendMix } from '../../../stores/beans/bean-form-rules';
import {
  addedOrigin,
  mixChange,
  offerBlendText,
  originPieces,
  originRemoveQuestion,
  originShares,
  originSummary,
  sharesOff,
} from '../../../stores/beans/bean-origin-rules';
import { storedText } from '../../../stores/beans/bean-page-rules';
import { positiveDecimal } from '../../../stores/core/number-text';
import { OriginSuggestions } from './origin-suggestions';

export type OriginKey = keyof IBeanInformation;

const NUMBERS: readonly OriginKey[] = [
  'percentage',
  'purchasing_price',
  'fob_price',
];

const PRICES: readonly OriginKey[] = ['purchasing_price', 'fob_price'];

const LABELS = new Map<OriginKey, string>(
  BEAN_VARIETY_FIELDS.map(([key, label]) => [key, label]),
);

export const MIX_OPTIONS: readonly ChoiceOption<string>[] = [
  { value: 'SINGLE_ORIGIN', label: 'BEAN_MIX_SINGLE_ORIGIN' },
  { value: 'BLEND', label: 'BEAN_MIX_BLEND' },
];

/**
 * The fields typed into in the grid of an origin: they stay there, also
 * emptied for a new value. Kept by the origin itself, as its index changes,
 * another bean may be edited next and the form has these parts twice.
 */
const typedInGrid = new WeakMap<IBeanInformation, ReadonlySet<OriginKey>>();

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
  /** The same as pieces of a line that wraps without a dot at its ends. */
  readonly pieces: readonly string[];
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
    PiecesComponent,
    SegmentComponent,
  ],
  styleUrl: './bean-origins.component.scss',
  templateUrl: './bean-origins.component.html',
})
export class BeanOriginsComponent {
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly uiToast = inject(UIToast);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly text = appText();
  private readonly language = appLanguage();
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
  /**
   * The origins as the page shows them: a stored bean without any shows
   * one empty origin to fill in, as a new bean has.
   */
  private readonly shown = computed<readonly IBeanInformation[]>(() =>
    this.origins().length > 0 ? this.origins() : [{} as IBeanInformation],
  );
  /**
   * Chosen by a tap; until then several origins show as rows, one stays open.
   * Like all that is held per index it starts anew with another mix, which
   * may be chosen in the other part of the page.
   */
  private readonly chosenOpen = linkedSignal<
    string,
    ReadonlySet<number> | null
  >({ source: () => this.mix(), computation: () => null });
  private readonly opened = computed(
    () => this.chosenOpen() ?? new Set(this.origins().length > 1 ? [] : [0]),
  );
  /**
   * The places of the fields of each origin with its details open, as they
   * were on opening: a detail typed into keeps its place until they close.
   */
  private readonly detailsOpened = linkedSignal<
    string,
    ReadonlyMap<number, OriginLayout>
  >({ source: () => this.mix(), computation: () => new Map() });
  /**
   * What was typed into a number, shown while it says the number stored: the
   * form has these parts twice, and the other one may have removed or copied
   * an origin.
   */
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
    offerBlendText(this.mix(), this.origins(), this.language(), this.text),
  );
  /** "Shares 90 %", which leads, and "10 % missing". */
  protected readonly shares = computed(() => {
    const [sum, ...rest] =
      originShares(this.mix(), this.origins(), this.language(), this.text) ??
      [];
    return sum ? { sum, rest } : undefined;
  });
  protected readonly sharesOff = computed(() =>
    sharesOff(this.mix(), this.origins()),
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
      : this.shown().map((origin, index) => ({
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
    this.shown().map((origin, index) => this.view(origin, index)),
  );

  protected readonly suggest = inject(OriginSuggestions).suggest;

  private view(origin: IBeanInformation, index: number): OriginView {
    const layout = this.layoutOf(origin);
    const held = this.detailsOpened().get(index);
    const grid = held ? [...held.grid, ...held.more] : layout.grid;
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
      pieces: originPieces(origin ?? {}),
      open,
      share,
      grid: grid.map((key) => this.cell(origin, index, key)),
      moreCount: (held ?? layout).more.length,
      moreOpen: !!held,
    };
  }

  private layoutOf(origin: IBeanInformation | undefined): OriginLayout {
    return originLayout(
      this.set(),
      origin ?? {},
      this.blend(),
      this.green(),
      typedInGrid.get(origin),
    );
  }

  private cell(
    origin: IBeanInformation | undefined,
    index: number,
    key: OriginKey,
  ): OriginCell {
    const number = NUMBERS.includes(key);
    const stored: unknown = origin?.[key];
    return {
      key,
      label: LABELS.get(key) ?? key,
      value: number ? this.numberShown(index, key, stored) : storedText(stored),
      kind: number ? 'decimal' : 'text',
      unit: key === 'percentage' ? '%' : '',
      recognised: index === 0 && this.recognised().has(`origin.${key}`),
    };
  }

  private numberShown(index: number, key: OriginKey, stored: unknown): string {
    const language = this.language();
    const typed = this.typed().get(`${index}.${key}`);
    return typed !== undefined &&
      positiveDecimal(typed, language) === positiveDecimal(stored)
      ? typed
      : PRICES.includes(key)
        ? moneyCellText(stored, language)
        : cellNumberText(stored, language);
  }

  protected setValue(index: number, key: OriginKey, text: string): void {
    const number = NUMBERS.includes(key);
    if (number) {
      this.typed.update((typed) => new Map(typed).set(`${index}.${key}`, text));
    }
    const origins = [...this.shown()];
    const before = origins[index];
    origins[index] = {
      ...(before ?? ({} as IBeanInformation)),
      [key]: number ? positiveDecimal(text, this.language()) : text,
    };
    const typedInto = new Set(typedInGrid.get(before));
    // A field of "More details" or "More fields" has its place there.
    if (
      this.withOrigins() &&
      !this.detailsOpened().get(index)?.more.includes(key)
    ) {
      typedInto.add(key);
    }
    typedInGrid.set(origins[index], typedInto);
    this.originsChange.emit(origins);
  }

  protected toggle(index: number): void {
    this.chosenOpen.set(toggled(this.opened(), index));
  }

  protected toggleDetails(index: number): void {
    this.detailsOpened.update((opened) => {
      const next = new Map(opened);
      if (!next.delete(index)) {
        next.set(index, this.layoutOf(this.shown()[index]));
      }
      return next;
    });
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
        this.text,
      );
      const answer = await QuestionSheetComponent.ask(
        this.modalController,
        {
          title: question,
          text: names.join('\n'),
          answers: [
            { answer: 'keep', text: this.text('CANCEL') },
            {
              answer: 'remove',
              text: this.text('BEAN_PAGE_ORIGIN_REMOVE'),
              isDanger: true,
            },
          ],
        },
        { tablet: this.tabletLayout.tablet() },
      );
      if (answer !== 'remove') {
        this.shownMix.set(this.mixValue());
        return;
      }
    }
    this.forgetByIndex();
    this.chosenOpen.set(null);
    this.mixChange.emit(next);
    this.originsChange.emit([...change.origins]);
  }

  protected copy(index: number): void {
    const origins = [...this.shown()];
    origins.splice(index + 1, 0, structuredClone(origins[index]));
    this.forgetByIndex();
    this.chosenOpen.set(new Set([index + 1]));
    this.originsChange.emit(origins);
    this.focus(`#${this.uid}-${index + 1}-head`);
  }

  protected add(): void {
    const origins = [...this.shown(), addedOrigin(this.shown())];
    this.chosenOpen.set(new Set([origins.length - 1]));
    this.originsChange.emit(origins);
    this.focus(`#${this.uid}-${origins.length - 1}-head`);
  }

  /** Removes an origin at once; "Undo" brings it back while nothing else changed. */
  protected async remove(index: number): Promise<void> {
    const before = this.origins();
    const origins = before.filter((_, at) => at !== index);
    this.forgetByIndex();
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

  /** What is held per origin index no longer fits once origins move or the mix changes. */
  private forgetByIndex(): void {
    this.typed.set(new Map());
    this.detailsOpened.set(new Map());
  }

  private focus(selector: string): void {
    focusAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector<HTMLElement>(selector),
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
