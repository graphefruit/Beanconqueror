import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  viewChild,
  viewChildren,
} from '@angular/core';

import { IonContent, IonIcon, IonSearchbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  archiveOutline,
  chevronForwardOutline,
  optionsOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { ActiveChipsComponent } from '../../../components/ui/active-chips/active-chips.component';
import { EmptyStateComponent } from '../../../components/ui/empty-state/empty-state.component';
import { FoldSectionComponent } from '../../../components/ui/fold-section/fold-section.component';
import { revealCard } from '../../../components/ui/list-row/reveal-card';
import { SentenceComponent } from '../../../components/ui/sentence/sentence.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import {
  SheetKey,
  SheetKeysComponent,
} from '../../../components/ui/sheet-keys/sheet-keys.component';
import { closeSheet } from '../../../components/ui/sheet/open-sheet';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import type { Sentence } from '../../../interfaces/i18n/sentence';
import { focusWhenShown } from '../../../services/a11y/focus-when-shown';
import { ReducedMotion } from '../../../services/a11y/reduced-motion.service';
import { appText } from '../../../services/i18n/app-language';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { BeanUsageStore } from '../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../stores/beans/bean.store';
import { BeanChoiceFilter } from './bean-choice-filter';
import { BeanChoiceListComponent } from './bean-choice-list.component';
import { ADD_PRESS } from './bean-chooser-keys';
import { BeansOnOffer, type FoldedState } from './beans-on-offer';
import { swapKey, type Blend } from './blend';
import { BlendBeansComponent } from './blend-beans.component';

/** Runs `then` once what is shown now has been laid out and measured. */
const twoFramesOn = (then: () => void) =>
  requestAnimationFrame(() => requestAnimationFrame(then));

/**
 * The bean of a brew, or several where they are asked for. The beans in stock come first; the
 * frozen ones and, for a brew that is stored already, the archive are folded below them. One tap
 * chooses and closes. The sheet answers with the uuids, or with the key at its foot that was
 * pressed.
 */
@Component({
  selector: 'app-bean-chooser',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ActiveChipsComponent,
    BeanChoiceListComponent,
    BlendBeansComponent,
    EmptyStateComponent,
    FoldSectionComponent,
    IonContent,
    IonIcon,
    IonSearchbar,
    SearchbarNameDirective,
    SentenceComponent,
    SheetEdgeComponent,
    SheetHeadComponent,
    SheetKeysComponent,
    TranslatePipe,
  ],
  providers: [BeanChoiceFilter, BeansOnOffer],
  host: { class: 'bq-page' },
  styleUrl: './bean-chooser.component.scss',
  templateUrl: './bean-chooser.component.html',
})
export class BeanChooserComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly reducedMotion = inject(ReducedMotion);
  private readonly beanStore = inject(BeanStore);
  private readonly beanHelper = inject(UIBeanHelper);
  private readonly t = appText();
  protected readonly usage = inject(BeanUsageStore).usage;
  protected readonly filter = inject(BeanChoiceFilter);
  protected readonly beans = inject(BeansOnOffer);

  public readonly title = input('');
  public readonly selectedValues = input<readonly string[]>([]);
  public readonly excluded = input<readonly string[]>([]);
  public readonly showFinished = input(false);
  public readonly multiple = input(false);
  /** A sentence below the title. */
  public readonly lead = input<Sentence>();
  /** The last grind size of the chosen one. */
  public readonly last = input('');
  /** The beans of a brew, to which each tap adds one. */
  public readonly blend = input<Blend>();
  /** What else can be done, at the foot of the sheet. */
  public readonly keys = input<readonly SheetKey[]>([]);

  private readonly content = viewChild.required(IonContent);
  private readonly lists = viewChildren(BeanChoiceListComponent);
  private readonly addKey = viewChild<ElementRef<HTMLElement>>('addKey');
  private readonly blendBeans = viewChild(BlendBeansComponent);

  protected readonly picked = linkedSignal(() => this.selectedValues());
  protected readonly footKeys = computed((): readonly SheetKey[] =>
    this.multiple()
      ? [{ press: 'take', text: this.t('CHOOSE'), isMain: true }]
      : this.keys(),
  );
  protected readonly heading = computed(() => {
    const blend = this.blend();
    if (blend) {
      const isBlend = blend.beans().length > 1;
      return this.t(isBlend ? 'BEAN_BLEND.TITLE' : 'BEAN_BLEND.ANOTHER');
    }
    const choose = this.multiple() ? 'CHOOSE_BEANS' : 'BREW_BEAN_PART_CHOOSE';
    return this.title() || this.t(choose);
  });
  /** At the foot, or else as a line at the end of the list. */
  protected readonly hasAddKey = computed(() =>
    this.keys().some(({ press }) => press === ADD_PRESS),
  );
  protected readonly swapKey = swapKey;

  public constructor() {
    addIcons({
      archiveOutline,
      chevronForwardOutline,
      optionsOutline,
    });
    this.beans.follow(
      computed(() => ({
        chosen: this.selectedValues(),
        excluded: this.blend()?.inBrew() ?? this.excluded(),
        withArchive: this.showFinished(),
      })),
    );
    afterNextRender(() => this.showChosen());
  }

  protected search(text: string): void {
    this.beans.query.set(text);
    this.showBeginning();
  }

  protected fold(state: FoldedState, isUnfolded: boolean): void {
    this.beans.fold(state, isUnfolded);
    if (isUnfolded) {
      this.bringIntoSight(state);
    }
  }

  protected async openFilter(): Promise<void> {
    const { all, countOf } = this.beans;
    if (await this.filter.open({ beans: all(), countOf })) {
      this.showBeginning();
    }
    this.focusFilter();
  }

  protected async removeChip(key: string): Promise<void> {
    const chip = this.filter.chips().find((one) => one.key === key);
    if (await this.filter.remove(key)) {
      this.beans.statusSaid.removed(chip?.label ?? '');
      if (this.filter.chips().length === 0) {
        this.focusFilter();
      }
    }
  }

  protected async resetFilter(): Promise<void> {
    if (await this.filter.reset()) {
      this.focusFilter();
    }
  }

  protected take(uuid: string): void {
    const blend = this.blend();
    if (blend) {
      blend.add(uuid);
      this.blendBeans()?.focusHead();
      return;
    }
    if (!this.multiple()) {
      this.close({ uuids: [uuid] });
      return;
    }
    this.picked.update((picked) =>
      picked.includes(uuid)
        ? picked.filter((one) => one !== uuid)
        : [...picked, uuid],
    );
  }

  /** A bean that is saved now was added for this brew, so it is chosen at once. */
  protected async add(): Promise<void> {
    const before = this.beanStore.byUuid();
    await this.beanHelper.addBean();
    const added = this.beanStore
      .entries()
      .find(({ config }) => !before.has(config.uuid));
    if (added) {
      this.take(added.config.uuid);
    }
    if (!added || this.multiple()) {
      this.focusAddKey();
    }
  }

  private focusAddKey(): void {
    const at = this.keys().findIndex(({ press }) => press === ADD_PRESS);
    const keys = this.host.nativeElement.querySelectorAll<HTMLElement>(
      'app-sheet-keys button',
    );
    (this.addKey()?.nativeElement ?? keys[at])?.focus();
  }

  protected press(pressed: string): void {
    if (pressed === ADD_PRESS) {
      void this.add();
      return;
    }
    this.close(
      this.multiple()
        ? { uuids: this.picked() }
        : { uuids: this.selectedValues(), pressed },
    );
  }

  /** Without an answer nothing was chosen. */
  protected close(answer?: {
    uuids: readonly string[];
    pressed?: string;
  }): void {
    void closeSheet(this.host.nativeElement, answer, answer && 'choose');
  }

  /**
   * Brings the row of the chosen bean into sight, and once more as the sheet comes in: only then
   * the rows are drawn, and with large text they are far higher than they were taken for.
   */
  private showChosen(): void {
    const [chosen] = this.selectedValues();
    if (!chosen) {
      return;
    }
    const sheet = this.host.nativeElement;
    const show = () =>
      sheet.isConnected && this.lists().forEach((list) => list.show(chosen));
    show();
    sheet
      .closest('ion-modal')
      ?.addEventListener('ionModalWillPresent', () => twoFramesOn(show), {
        once: true,
      });
  }

  /** Once the rows are drawn anew: the list that was there can be gone by then. */
  private showBeginning(): void {
    afterNextRender(
      () => {
        const [list] = this.lists();
        if (list) {
          list.showFirst();
        } else {
          void this.content().scrollToTop(0);
        }
      },
      { injector: this.injector },
    );
  }

  /** What unfolds at the end of the sheet would lie below it. */
  private bringIntoSight(group: FoldedState): void {
    afterNextRender(
      () =>
        void revealCard(
          this.content(),
          this.host.nativeElement.querySelector(`[data-group="${group}"]`),
          !this.reducedMotion.on(),
        ),
      { injector: this.injector },
    );
  }

  private focusFilter(): void {
    focusWhenShown(
      this.host.nativeElement.querySelector<HTMLElement>(
        'app-sheet-head .action',
      ),
    );
  }
}
