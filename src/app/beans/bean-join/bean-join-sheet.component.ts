import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
} from '@angular/core';

import { IonContent, IonFooter, IonIcon, IonSearchbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { warningOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { windowSizes } from '../../../classes/angular/window-size';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { CHOSEN_ROLE } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { EmptyStateComponent } from '../../../components/ui/empty-state/empty-state.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import {
  SheetKey,
  SheetKeysComponent,
} from '../../../components/ui/sheet-keys/sheet-keys.component';
import { closeSheet } from '../../../components/ui/sheet/open-sheet';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../../components/virtual-list/virtual-list.component';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { IBean } from '../../../interfaces/bean/iBean';
import { Announcer } from '../../../services/a11y/announcer.service';
import { listStatusAnnouncer } from '../../../services/a11y/list-status';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { storedText } from '../../../stores/beans/bean-page-rules';
import { PackGroupStore } from '../../../stores/beans/pack-group.store';
import { bagsToJoin, JoinBag } from '../../../stores/beans/pack-join-rules';
import { PackJoinStore } from '../../../stores/beans/pack-join.store';
import { contradictions } from '../../../stores/beans/pack-suggestion-rules';
import { countKey } from '../../../stores/core/count-key';
import { nameMatches } from '../../../stores/core/name-match';
import { positiveDecimal } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import { BeanWhoComponent } from '../bean-who/bean-who.component';
import { coffeeRow } from './bean-join-texts';
import { BeanTickRowComponent } from './bean-tick-row.component';
import { injectPackTexts } from './join-context';
import { JoinTicks } from './join-ticks';

/** What the sheets close with: a bean of each bag to join. */
export interface JoinChoice {
  readonly uuids: readonly string[];
  /** Of a suggestion, the bags that were not wanted. */
  readonly leftOut: readonly string[];
}

/** The height of a row before it is measured. */
const ROW_ESTIMATE = 66;
/** A phone on its side is no higher than this. */
const LOW_SCREEN_PX = 500;

/**
 * The bags that the one of `bean` can be joined with, to search and to tick. What speaks
 * against one coffee is said above the key, which only takes from the list, so the row that
 * was ticked stays under the finger, unless the note would cover its tick; it stops nobody.
 */
@Component({
  selector: 'app-bean-join-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    BeanTickRowComponent,
    BeanWhoComponent,
    EmptyStateComponent,
    IonContent,
    IonFooter,
    IonIcon,
    IonSearchbar,
    SearchbarNameDirective,
    SheetEdgeComponent,
    SheetHeadComponent,
    SheetKeysComponent,
    VirtualListComponent,
    VirtualRowDirective,
  ],
  templateUrl: './bean-join-sheet.component.html',
  styleUrl: './bean-join-sheet.component.scss',
})
export class BeanJoinSheetComponent {
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly announcer = inject(Announcer);
  private readonly packGroups = inject(PackGroupStore);
  private readonly packJoin = inject(PackJoinStore);
  private readonly texts = injectPackTexts();
  private readonly t = appText();
  private readonly language = appLanguage();

  public readonly bean = input.required<DeepReadonly<IBean>>();

  protected readonly large = largeTextOfApp();
  private readonly windowSize = windowSizes();
  protected readonly low = computed(() => {
    this.windowSize();
    const { innerWidth, innerHeight } = window;
    return innerHeight <= LOW_SCREEN_PX && innerWidth > innerHeight;
  });
  protected readonly query = signal('');
  protected readonly estimate = ROW_ESTIMATE;
  protected readonly keyOf = ({ key }: JoinBag): string => key;

  protected readonly degree = computed(() =>
    positiveDecimal(this.bean().roast_range),
  );
  private readonly own = computed(() => this.packGroups.together(this.bean()));
  private readonly bags = computed(() =>
    bagsToJoin(this.packJoin.beans(), this.own()),
  );
  protected readonly found = computed(() => {
    const query = this.query();
    return this.bags().filter(({ beans: [first] }) =>
      [first.name, first.roaster].some((text) =>
        nameMatches(storedText(text), query),
      ),
    );
  });
  protected readonly ticks = new JoinTicks(() => this.bags());
  protected readonly different = computed(() => {
    const beans = this.ticks.ticked().flatMap((bag) => bag.beans);
    const fields = contradictions([...this.own(), ...beans]);
    return beans.length > 0 && fields.length > 0
      ? this.t('BEAN_PACK_DIFFERENT', {
          fields: fields.map((field) => this.t(field)).join(', '),
        })
      : '';
  });
  protected readonly keys = computed((): SheetKey[] => [
    {
      press: 'join',
      text: this.t('BEAN_PACK_JOIN'),
      isMain: true,
      isWaiting: this.ticks.cards() === 0,
    },
  ]);

  public constructor() {
    addIcons({ warningOutline });
    listStatusAnnouncer('bean-join', () => ({
      narrowed: this.query().trim() !== '',
      status: this.counted('BEAN_PACK_COUNT_OF'),
      count: this.counted('BEAN_PACK_COUNT'),
    }));
  }

  private counted(prefix: string): string {
    const count = this.bags().length;
    return this.t(countKey(prefix, count, this.language()).key, {
      shown: this.found().length,
      count,
    });
  }

  protected rowOf(bag: JoinBag) {
    return coffeeRow(bag, this.texts());
  }

  protected toggle(bag: JoinBag): void {
    const before = this.different();
    this.ticks.toggle(bag);
    const now = this.different();
    if (now !== before) {
      this.announcer.announce(
        now || this.t('BEAN_JOIN_NO_DIFFERENCE_SCREEN_READER'),
      );
      afterNextRender(() => this.keepInSight(bag), { injector: this.injector });
    }
  }

  /** The note takes from the list: where it covers the tick just set, the row moves above it. */
  private keepInSight({ key }: JoinBag): void {
    const row = this.host.querySelector(`[data-bag="${CSS.escape(key)}"]`);
    const list = this.host.querySelector('ion-content');
    const tick = row?.querySelector('.box').getBoundingClientRect();
    if (tick && tick.bottom > list.getBoundingClientRect().bottom) {
      row.scrollIntoView({ block: 'nearest' });
    }
  }

  protected close(): void {
    void closeSheet(this.host);
  }

  protected join(): void {
    const choice: JoinChoice = {
      uuids: [this.bean().config.uuid, ...this.ticks.uuids()],
      leftOut: [],
    };
    void closeSheet(this.host, choice, CHOSEN_ROLE);
  }
}
