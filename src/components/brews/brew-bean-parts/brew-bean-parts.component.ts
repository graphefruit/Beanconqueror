import { formatNumber } from '@angular/common';
import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  linkedSignal,
  LOCALE_ID,
  output,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';

import {
  IonButton,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addCircleOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { BeanModalSelectComponent } from '../../../app/beans/bean-modal-select/bean-modal-select.component';
import { IBrewBeanPart } from '../../../interfaces/brew/iBrewBeanPart';
import { BrewBeanNames } from '../../../services/brewBeanNames/brew-bean-names';
import { BeanStore } from '../../../stores/beans/bean.store';
import {
  BeanPartWeight,
  formBeansOfParts,
  gramsOfText,
  partsHaveBeanWeightIn,
  withAddedPart,
  withoutPart,
  withPartBean,
  withPartWeight,
} from '../../../stores/brews/brew-bean-form-rules';
import { titleText } from '../../../stores/brews/brew-bean-names';
import { ScaleTake } from '../../../stores/brews/brew-bean-scale-rules';

/** A part asks for its weight from the scale. */
export interface BeanPartScaleRequest {
  readonly index: number;
  readonly key: BeanPartWeight;
  /** How the part is named, to say its weight. */
  readonly name: string;
}

/** The last take from the scale that is explained at its part. */
export interface BeanPartScaleHint {
  readonly part: number;
  readonly key: BeanPartWeight;
  /** The weight of the part after the take: the hint goes once it changes. */
  readonly grams: number;
  readonly take: ScaleTake;
}

interface BeanPartRow {
  readonly index: number;
  readonly tabId: string;
  /** The bean, or "Bean 2" for a place without one. */
  readonly name: string;
  /** The bean on the tab, shortened when narrow. */
  readonly tabName: string;
  /** What tells the bean apart from one of the same name; '' for none. */
  readonly tabApart: string;
  readonly chosen: boolean;
  /** The dose on the tab, e.g. "9 g". */
  readonly dose: string;
  readonly tabLabel: string;
  readonly grindWeight: number | '';
  readonly beanWeightIn: number | '';
  /** The other beans of the brew, not offered for this part. */
  readonly others: readonly string[];
}

/** Wider than the faded edge of the tab list, so a bit of the next tab is clear. */
const TAB_PEEK = 32;

/**
 * The beans of a brew made with more than one, as tabs with the doses of the
 * chosen bean below. Every change gives a new list of parts; the form derives
 * the bean and the totals from it. Without a live region: a screen reader
 * would say every key typed.
 */
@Component({
  selector: 'brew-bean-parts',
  templateUrl: './brew-bean-parts.component.html',
  styleUrls: ['./brew-bean-parts.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonItem, IonLabel, IonInput, IonButton, IonIcon],
})
export class BrewBeanPartsComponent {
  private readonly modalController = inject(ModalController);
  private readonly beanStore = inject(BeanStore);
  private readonly beanNames = inject(BrewBeanNames);
  private readonly translate = inject(TranslateService);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  public readonly parts = input.required<readonly IBrewBeanPart[]>();
  /** The weight of the beans is a shown parameter: its total is shown. */
  public readonly beanWeightInShown = input(false);
  /** The ground coffee is a shown parameter: its total is shown. */
  public readonly grindWeightShown = input(true);
  public readonly scaleConnected = input(false);
  /** The part whose tab is chosen and focused once shown, e.g. a bean just added. */
  public readonly focusPart = input<number | undefined>(undefined);
  public readonly scaleHint = input<BeanPartScaleHint | undefined>(undefined);

  public readonly partsChange = output<IBrewBeanPart[]>();
  public readonly scaleWeightRequested = output<BeanPartScaleRequest>();
  /** Given before the parts without it, so the form moves what it keeps per part. */
  public readonly partRemoved = output<number>();
  public readonly ratioCalculatorRequested = output<void>();

  protected readonly panelId = 'brew-bean-parts-panel';

  /** Also shown when the parts have one, so no entered weight is hidden. */
  protected readonly withBeanWeightIn = computed(
    () => this.beanWeightInShown() || partsHaveBeanWeightIn(this.parts()),
  );

  private readonly pendingFocus = linkedSignal(() => this.focusPart());
  private readonly selected = linkedSignal(() => this.focusPart() ?? 0);
  protected readonly activeIndex = computed(() =>
    Math.max(0, Math.min(this.selected(), this.parts().length - 1)),
  );

  protected readonly rows = computed<BeanPartRow[]>(() => {
    const parts = this.parts();
    const beans = this.beanStore.byUuid();
    const titles = this.beanNames.partTitles(parts, (_uuid) =>
      beans.get(_uuid),
    );
    return parts.map((_part, _i) => {
      const title =
        _part.bean === ''
          ? {
              name: this.translate.instant('BREW_BEAN_PART_NUMBER', {
                number: _i + 1,
              }) as string,
              apart: '',
            }
          : titles[_i];
      const name = titleText(title);
      const grams = _part.grind_weight > 0 ? _part.grind_weight : 0;
      return {
        index: _i,
        tabId: `brew-bean-part-${_i}`,
        name,
        tabName: title.name,
        tabApart: title.apart,
        chosen: _part.bean !== '' && beans.has(_part.bean),
        dose: grams > 0 ? this.beanNames.grams(grams) : '– g',
        tabLabel:
          grams > 0
            ? (this.translate.instant('A11Y.BREW_BEAN_PART_TAB', {
                bean: name,
                grams: this.number(grams),
              }) as string)
            : name,
        grindWeight: grams > 0 ? grams : '',
        beanWeightIn:
          (_part.bean_weight_in ?? 0) > 0 ? _part.bean_weight_in : '',
        others: parts
          .filter((_other, _j) => _j !== _i && _other.bean !== '')
          .map((_other) => _other.bean),
      };
    });
  });

  /** The tab shown, as a list, so its fields are new for each bean. */
  protected readonly panel = computed(() => [this.rows()[this.activeIndex()]]);

  protected readonly totals = computed(() => {
    const beans = formBeansOfParts(this.parts());
    return {
      grindWeight: this.number(beans.grind_weight),
      beanWeightIn: this.number(beans.bean_weight_in),
    };
  });

  /** Another open bean is there that the brew does not use yet. */
  protected readonly anotherBeanAvailable = computed(() => {
    const used = new Set(this.parts().map((_part) => _part.bean));
    return this.beanStore
      .entries()
      .some((_bean) => !_bean.finished && !used.has(_bean.config.uuid));
  });

  /** The tab list is scrolled: more tabs before or after the visible ones. */
  protected readonly moreBefore = signal(false);
  protected readonly moreAfter = signal(false);

  /** The scale hint, while the weight it explains is still the one entered. */
  protected readonly shownHint = computed(() => {
    const hint = this.scaleHint();
    if (!hint?.take.note) {
      return undefined;
    }
    if ((this.parts()[hint.part]?.[hint.key] ?? 0) !== hint.grams) {
      return undefined;
    }
    return {
      part: hint.part,
      key: hint.key,
      text: `BREW_BEAN_PART_SCALE_${hint.take.note}`,
      params: {
        reading: this.beanNames.grams(hint.take.reading),
        minus: this.beanNames.grams(hint.take.minus),
      },
    };
  });

  private readonly tabList =
    viewChild.required<ElementRef<HTMLElement>>('tabList');
  private readonly tabs = viewChildren<ElementRef<HTMLElement>>('tab');

  constructor() {
    addIcons({ addCircleOutline });
    // The width of the tab list changes as the add button and fonts load.
    afterNextRender(() => {
      const resized = new ResizeObserver(() => this.scrolled());
      resized.observe(this.tabList().nativeElement);
      this.destroyRef.onDestroy(() => resized.disconnect());
    });
    afterRenderEffect(() => {
      const tab = this.tabs()[this.activeIndex()]?.nativeElement;
      if (!tab) {
        return;
      }
      this.scrollToTab(tab);
      if (this.pendingFocus() !== undefined) {
        this.pendingFocus.set(undefined);
        tab.focus();
      }
    });
  }

  protected select(index: number) {
    this.leaveField();
    this.selected.set(index);
  }

  /** Arrows, Home and End move through the tabs and choose the one reached. */
  protected tabKey(event: KeyboardEvent) {
    const last = this.parts().length - 1;
    const now = this.activeIndex();
    const next = {
      ArrowRight: now === last ? 0 : now + 1,
      ArrowLeft: now === 0 ? last : now - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) {
      return;
    }
    event.preventDefault();
    this.selected.set(next);
    this.pendingFocus.set(next);
  }

  protected scrolled() {
    const list = this.tabList().nativeElement;
    this.moreBefore.set(list.scrollLeft > 1);
    this.moreAfter.set(
      list.scrollLeft + list.clientWidth < list.scrollWidth - 1,
    );
  }

  protected setWeight(index: number, key: BeanPartWeight, value: unknown) {
    const grams = gramsOfText(value as string);
    if (grams === (this.parts()[index]?.[key] ?? 0)) {
      return;
    }
    this.partsChange.emit(withPartWeight(this.parts(), index, key, grams));
  }

  protected takeFromScale(row: BeanPartRow, key: BeanPartWeight) {
    this.scaleWeightRequested.emit({ index: row.index, key, name: row.name });
  }

  protected remove(index: number) {
    const parts = withoutPart(this.parts(), index);
    this.partRemoved.emit(index);
    if (parts.length >= 2) {
      const next = Math.max(0, index - 1);
      this.selected.set(next);
      this.pendingFocus.set(next);
    }
    this.partsChange.emit(parts);
  }

  protected async chooseBean(row: BeanPartRow) {
    const bean = await BeanModalSelectComponent.chooseOne(
      this.modalController,
      row.chosen ? [this.parts()[row.index].bean] : [],
      row.others,
    );
    if (bean !== undefined) {
      this.partsChange.emit(withPartBean(this.parts(), row.index, bean));
    }
  }

  protected async addBean() {
    this.leaveField();
    const bean = await BeanModalSelectComponent.chooseOne(
      this.modalController,
      [],
      this.parts()
        .map((_part) => _part.bean)
        .filter((_bean) => _bean !== ''),
    );
    if (bean !== undefined) {
      const added = this.parts().length;
      this.selected.set(added);
      this.pendingFocus.set(added);
      this.partsChange.emit(withAddedPart(this.parts(), bean));
    }
  }

  private number(grams: number): string {
    return formatNumber(grams, this.locale, '.0-2');
  }

  /**
   * Scrolls only the tab list, so the page stays where it is. A bit of the
   * tab next to it stays in sight, faded, to show there are more.
   */
  private scrollToTab(tab: HTMLElement) {
    const list = this.tabList().nativeElement;
    const start = tab.offsetLeft - TAB_PEEK;
    const end = tab.offsetLeft + tab.offsetWidth + TAB_PEEK;
    if (start < list.scrollLeft) {
      list.scrollLeft = start;
    } else if (end > list.scrollLeft + list.clientWidth) {
      list.scrollLeft = end - list.clientWidth;
    }
    this.scrolled();
  }

  /**
   * A field gives its value only once left. WebKit keeps the focus in it when
   * a tab is tapped, and the panel of the next tab would drop it unsaved.
   */
  private leaveField() {
    const field = document.activeElement;
    if (field instanceof HTMLElement && field.closest('.bean-part-panel')) {
      field.blur();
    }
  }
}
