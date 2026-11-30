import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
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
import { addOutline, trashOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { BeanModalSelectComponent } from '../../../app/beans/bean-modal-select/bean-modal-select.component';
import { IBrewBeanPart } from '../../../interfaces/brew/iBrewBeanPart';
import { BrewBeanNames } from '../../../services/brewBeanNames/brew-bean-names';
import { BeanStore } from '../../../stores/beans/bean.store';
import {
  BeanPartWeight,
  gramsOfText,
  partsHaveBeanWeightIn,
  withAddedPart,
  withoutPart,
  withPartBean,
  withPartWeight,
} from '../../../stores/brews/brew-bean-form-rules';

/** The scale weight asked for one weight of a part. */
export interface BeanPartScaleRequest {
  readonly index: number;
  readonly key: BeanPartWeight;
  /** How the part is named, for the voice that says the weight. */
  readonly name: string;
}

interface BeanPartRow {
  readonly index: number;
  readonly id: string;
  /** The bean, or "Bean 2" for a place without one. */
  readonly name: string;
  readonly chosen: boolean;
  readonly grindWeight: number | '';
  readonly beanWeightIn: number | '';
  /** The other beans of the brew, not offered for this part. */
  readonly others: readonly string[];
  /** The previous part took its weight from the scale: tare before this one. */
  readonly tareHint: boolean;
}

/**
 * The beans of a brew made with more than one, each with its doses. Every
 * change gives a new list of parts; the form derives the bean and the totals
 * from it. Without a live region: a screen reader would say every key typed.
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

  public readonly parts = input.required<readonly IBrewBeanPart[]>();
  /** The weight of the beans is a shown parameter. */
  public readonly beanWeightInShown = input(false);
  public readonly scaleConnected = input(false);
  /** The part whose heading takes the focus once shown, e.g. a bean just added. */
  public readonly focusPart = input<number | undefined>(undefined);

  public readonly partsChange = output<IBrewBeanPart[]>();
  public readonly scaleWeightRequested = output<BeanPartScaleRequest>();
  public readonly tareRequested = output<void>();

  /** Also shown when the parts have one, so no entered weight is hidden. */
  protected readonly withBeanWeightIn = computed(
    () => this.beanWeightInShown() || partsHaveBeanWeightIn(this.parts()),
  );

  /** The part that took its weight from the scale last. */
  private readonly takenFromScale = signal<number | undefined>(undefined);
  private readonly pendingFocus = linkedSignal(() => this.focusPart());

  protected readonly rows = computed<BeanPartRow[]>(() => {
    const parts = this.parts();
    const beans = this.beanStore.byUuid();
    const names = this.beanNames.partNames(parts, (_uuid) => beans.get(_uuid));
    const taken = this.takenFromScale();
    return parts.map((_part, _i) => {
      const chosen = _part.bean !== '' && beans.has(_part.bean);
      return {
        index: _i,
        id: `brew-bean-part-${_i}`,
        name:
          _part.bean === ''
            ? (this.translate.instant('BREW_BEAN_PART_NUMBER', {
                number: _i + 1,
              }) as string)
            : names[_i],
        chosen,
        grindWeight: _part.grind_weight > 0 ? _part.grind_weight : '',
        beanWeightIn:
          (_part.bean_weight_in ?? 0) > 0 ? _part.bean_weight_in : '',
        others: parts
          .filter((_other, _j) => _j !== _i && _other.bean !== '')
          .map((_other) => _other.bean),
        tareHint: taken !== undefined && taken === _i - 1,
      };
    });
  });

  /** Another open bean is there that the brew does not use yet. */
  protected readonly anotherBeanAvailable = computed(() => {
    const used = new Set(this.parts().map((_part) => _part.bean));
    return this.beanStore
      .entries()
      .some((_bean) => !_bean.finished && !used.has(_bean.config.uuid));
  });

  private readonly headings =
    viewChildren<ElementRef<HTMLElement>>('partHeading');

  constructor() {
    addIcons({ addOutline, trashOutline });
    afterRenderEffect(() => {
      const index = this.pendingFocus();
      const heading = index === undefined ? undefined : this.headings()[index];
      if (heading) {
        this.pendingFocus.set(undefined);
        // Ionic shows an item once it is ready; a hidden heading takes no focus.
        const item =
          heading.nativeElement.closest<HTMLIonItemElement>('ion-item');
        void (item?.componentOnReady?.() ?? Promise.resolve()).then(() =>
          heading.nativeElement.focus(),
        );
      }
    });
  }

  protected setWeight(index: number, key: BeanPartWeight, value: unknown) {
    const grams = gramsOfText(value as string);
    if (grams === (this.parts()[index]?.[key] ?? 0)) {
      return;
    }
    this.partsChange.emit(withPartWeight(this.parts(), index, key, grams));
  }

  protected takeFromScale(row: BeanPartRow, key: BeanPartWeight) {
    this.takenFromScale.set(row.index);
    this.scaleWeightRequested.emit({ index: row.index, key, name: row.name });
  }

  protected tare() {
    this.takenFromScale.set(undefined);
    this.tareRequested.emit();
  }

  protected remove(index: number) {
    const parts = withoutPart(this.parts(), index);
    if (parts.length >= 2) {
      this.pendingFocus.set(Math.max(0, index - 1));
    }
    this.takenFromScale.set(undefined);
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
      this.pendingFocus.set(this.parts().length);
      this.partsChange.emit(withAddedPart(this.parts(), bean));
    }
  }
}
