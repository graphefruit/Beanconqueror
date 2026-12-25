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
  snowOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { ActiveChipsComponent } from '../../../components/ui/active-chips/active-chips.component';
import { EmptyStateComponent } from '../../../components/ui/empty-state/empty-state.component';
import { FoldSectionComponent } from '../../../components/ui/fold-section/fold-section.component';
import { revealCard } from '../../../components/ui/list-row/reveal-card';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import {
  SheetKey,
  SheetKeysComponent,
} from '../../../components/ui/sheet-keys/sheet-keys.component';
import { closeSheet } from '../../../components/ui/sheet/open-sheet';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { focusWhenShown } from '../../../services/a11y/focus-when-shown';
import { ReducedMotion } from '../../../services/a11y/reduced-motion.service';
import { appText } from '../../../services/i18n/app-language';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { BeanUsageStore } from '../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../stores/beans/bean.store';
import { BeanChoiceFilter } from './bean-choice-filter';
import { BeanChoiceListComponent } from './bean-choice-list.component';
import { BeansOnOffer, type FoldedState } from './beans-on-offer';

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
    EmptyStateComponent,
    FoldSectionComponent,
    IonContent,
    IonIcon,
    IonSearchbar,
    SearchbarNameDirective,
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
  /** What else can be done, at the foot of the sheet. */
  public readonly keys = input<readonly SheetKey[]>([]);

  private readonly content = viewChild.required(IonContent);
  private readonly lists = viewChildren(BeanChoiceListComponent);
  private readonly addKey =
    viewChild.required<ElementRef<HTMLElement>>('addKey');

  protected readonly picked = linkedSignal(() => this.selectedValues());
  protected readonly footKeys = computed((): readonly SheetKey[] =>
    this.multiple()
      ? [{ press: 'take', text: this.t('CHOOSE'), isMain: true }]
      : this.keys(),
  );

  public constructor() {
    addIcons({
      archiveOutline,
      chevronForwardOutline,
      optionsOutline,
      snowOutline,
    });
    this.beans.follow(
      computed(() => ({
        chosen: this.selectedValues(),
        excluded: this.excluded(),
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
      this.addKey().nativeElement.focus();
    }
  }

  protected press(pressed: string): void {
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
