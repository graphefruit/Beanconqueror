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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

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
import { Subscription } from 'rxjs';

import { BeanModalSelectComponent } from '../../../app/beans/bean-modal-select/bean-modal-select.component';
import { BluetoothScale } from '../../../classes/devices/bluetoothDevice';
import { IBrewBeanPart } from '../../../interfaces/brew/iBrewBeanPart';
import { BrewBeanNames } from '../../../services/brewBeanNames/brew-bean-names';
import { CoffeeBluetoothDevicesService } from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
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
import {
  NO_SCALE_TAKES,
  scaleReading,
  scaleTake,
  ScaleTakes,
  scaleTakesWithoutPart,
} from '../../../stores/brews/brew-bean-scale-rules';

/** A weight of a part taken from the scale, to be said. */
export interface BeanPartScaleTake {
  /** How the part is named. */
  readonly name: string;
  readonly grams: number;
}

interface BeanPartRow {
  readonly index: number;
  readonly tabId: string;
  /** The bean, or "Bean 2" for a place without one. */
  readonly name: string;
  readonly chosen: boolean;
  /** The dose on the tab, e.g. "9 g". */
  readonly dose: string;
  readonly tabLabel: string;
  readonly grindWeight: number | '';
  readonly beanWeightIn: number | '';
  /** The other beans of the brew, not offered for this part. */
  readonly others: readonly string[];
}

/** What the last take from the scale took off its reading, to be shown. */
interface ShownTake {
  readonly part: number;
  readonly key: BeanPartWeight;
  readonly reading: string;
  readonly minus: string;
}

/** As wide as the faded edge of the tab list. */
const TAB_PEEK = 24;

const NO_TAKES: Record<BeanPartWeight, ScaleTakes> = {
  grind_weight: NO_SCALE_TAKES,
  bean_weight_in: NO_SCALE_TAKES,
};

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
  private readonly bleManager = inject(CoffeeBluetoothDevicesService);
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

  public readonly partsChange = output<IBrewBeanPart[]>();
  public readonly scaleWeightTaken = output<BeanPartScaleTake>();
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
    const names = this.beanNames.partNames(parts, (_uuid) => beans.get(_uuid));
    return parts.map((_part, _i) => {
      const name =
        _part.bean === ''
          ? (this.translate.instant('BREW_BEAN_PART_NUMBER', {
              number: _i + 1,
            }) as string)
          : names[_i];
      const grams = _part.grind_weight > 0 ? _part.grind_weight : 0;
      return {
        index: _i,
        tabId: `brew-bean-part-${_i}`,
        name,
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

  protected readonly shownTake = signal<ShownTake | undefined>(undefined);

  private takes = NO_TAKES;
  private watchedScale: BluetoothScale | undefined;
  private scaleReadings: Subscription | undefined;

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

  /** The app tared the scale: the next bean counts from 0. */
  public scaleTared() {
    this.takes = NO_TAKES;
    this.shownTake.set(undefined);
  }

  protected select(index: number) {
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
    this.watchScale();
    const take = scaleTake(
      this.takes[key],
      row.index,
      this.bleManager.getScaleWeight(),
    );
    this.takes = { ...this.takes, [key]: take.takes };
    this.shownTake.set(
      take.minus > 0
        ? {
            part: row.index,
            key,
            reading: this.beanNames.grams(take.reading),
            minus: this.beanNames.grams(take.minus),
          }
        : undefined,
    );
    this.partsChange.emit(
      withPartWeight(this.parts(), row.index, key, take.grams),
    );
    this.scaleWeightTaken.emit({ name: row.name, grams: take.grams });
  }

  protected remove(index: number) {
    const parts = withoutPart(this.parts(), index);
    this.takes = {
      grind_weight: scaleTakesWithoutPart(this.takes.grind_weight, index),
      bean_weight_in: scaleTakesWithoutPart(this.takes.bean_weight_in, index),
    };
    this.shownTake.set(undefined);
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
   * Follows the readings of the scale, which tell a scale tared in between
   * from beans weighed one after the other.
   */
  private watchScale() {
    const scale = this.bleManager.getScale();
    if (!scale || scale === this.watchedScale) {
      return;
    }
    this.scaleReadings?.unsubscribe();
    this.watchedScale = scale;
    this.scaleReadings = scale.weightChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((_weight) => {
        this.takes = {
          grind_weight: scaleReading(this.takes.grind_weight, _weight.actual),
          bean_weight_in: scaleReading(
            this.takes.bean_weight_in,
            _weight.actual,
          ),
        };
      });
  }
}
