import {
  afterNextRender,
  computed,
  Directive,
  effect,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { IonBackButton, IonContent, IonHeader } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { leadUpWithHardwareBack } from '../../classes/angular/lead-one-level-up';
import { BeanFieldsTab } from '../../components/beans/bean-fields-editor/bean-fields-editor.component';
import { HeaderComponent } from '../../components/header/header.component';
import { FieldsTab } from '../../components/parameter/brew-fields-editor/brew-fields-editor.component';
import { FieldsPane } from '../../components/parameter/fields-bar/fields-pane';
import { EmptyStateComponent } from '../../components/ui/empty-state/empty-state.component';
import {
  SplitShown,
  SplitViewComponent,
} from '../../components/ui/split-view/split-view.component';
import PREPARATION_TRACKING from '../../data/tracking/preparationTracking';
import {
  focusAfterRender,
  revealAfterRender,
} from '../../services/a11y/focus-when-shown';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIPreparationHelper } from '../../services/uiPreparationHelper';
import { BEAN_FIELD_PAGES } from '../../stores/beans/bean-field-rows-rules';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { PreparationCustomParametersComponent } from '../preparation/preparation-custom-parameters/preparation-custom-parameters.component';
import { focusControl } from '../settings/group/focus-setting';
import { FieldsBeanPage } from './fields-bean.page';
import { FieldsOverviewComponent } from './fields-overview.component';
import { FieldsTemplatePage } from './fields-template.page';

/** The row of the overview that opens each tab of the page of a bean. */
const BEAN_ROWS: Readonly<Record<BeanFieldsTab, string>> = {
  form: BEAN_FIELD_PAGES.bean_manage_parameters.path,
  card: BEAN_FIELD_PAGES.bean_visible_list_view_parameters.path,
};
const BEAN_TABS = Object.keys(BEAN_ROWS) as BeanFieldsTab[];

let nextId = 0;

/** What the template of the two overviews, `fields-list.page.html`, is made of. */
export const FIELDS_LIST_IMPORTS = [
  TranslatePipe,
  HeaderComponent,
  SplitViewComponent,
  EmptyStateComponent,
  FieldsOverviewComponent,
  PreparationCustomParametersComponent,
  FieldsTemplatePage,
  FieldsBeanPage,
  IonHeader,
  IonBackButton,
  IonContent,
];

/**
 * An overview of the fields. On a phone a row opens a page, or the dialog of a method, over
 * it. On a tablet it opens in a column: beside the overview where there is room for both,
 * else in its place. Turning the tablet moves between the two and keeps what is open, its
 * tab and what was typed there. Back leaves the overview, and only what stands alone leads
 * to the overview first.
 */
@Directive()
export abstract class FieldsListPage {
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly preparations = inject(PreparationStore).entries;
  private readonly preparationHelper = inject(UIPreparationHelper);
  private readonly analytics = inject(UIAnalytics);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** What the rows say, and with it the tab they open. */
  protected abstract readonly mode: 'fields' | 'views';
  protected abstract readonly title: string;
  /** Where Back leads without a page before this one. */
  protected abstract readonly home: string;
  /** What the empty column asks for. */
  protected abstract readonly chooseText: string;

  /** Of its own, as both overviews can be on the page at once. */
  protected readonly paneTitle = `fields-pane-title-${nextId++}`;
  /** Counts how often this page was opened, also by coming back to it. */
  protected readonly opening = signal(0);

  /** The row chosen in the column: the template, a page of a bean, or the uuid of a method. */
  private readonly chosen = signal<string | undefined>(undefined);
  protected readonly tab = signal<FieldsTab>('form');
  /** The method of the column, as a list of none or one. */
  protected readonly methods = computed(() =>
    this.preparations().filter(
      ({ config, finished }) => config.uuid === this.chosen() && !finished,
    ),
  );
  /** The tab of the page of a bean, where one of its two rows is chosen. */
  protected readonly beanTab = computed(() =>
    BEAN_TABS.find((tab) => BEAN_ROWS[tab] === this.chosen()),
  );
  /** What is chosen, unless it is a method that is no longer in the list. */
  protected readonly shown = computed(() => {
    const chosen = this.chosen();
    return this.methods().length > 0 ||
      chosen === 'template' ||
      this.beanTab() !== undefined
      ? chosen
      : undefined;
  });
  /** Takes the place of the overview without room for both; so does what stood beside it. */
  private readonly opened = linkedSignal<boolean, boolean>({
    source: this.tabletLayout.split,
    computation: (split, before) => split || before?.value === true,
  });
  protected readonly layout = computed((): SplitShown => {
    const opened = this.opened();
    return this.tabletLayout.split()
      ? 'both'
      : opened && this.shown() !== undefined
        ? 'detail'
        : 'list';
  });
  protected readonly pane = computed((): FieldsPane =>
    this.layout() === 'both' ? 'beside' : 'alone',
  );

  public constructor() {
    leadUpWithHardwareBack(
      () => this.layout() === 'detail',
      () => this.close(),
    );
    // Turned upright, the list goes and takes the focus of its row along.
    let before: SplitShown | undefined;
    effect(() => {
      const layout = this.layout();
      const list = this.host.nativeElement.querySelector('.bq-split-list');
      if (
        before === 'both' &&
        layout === 'detail' &&
        list?.contains(document.activeElement)
      ) {
        this.focusPane();
      }
      // The list comes back with less of it rolled away than before.
      if (before === 'detail' && layout === 'both') {
        revealAfterRender(this.injector, () => this.shownRow());
      }
      before = layout;
    });
  }

  public ionViewWillEnter(): void {
    this.opening.update((count) => count + 1);
  }

  /** A row was pressed. */
  protected open(row: string): void {
    const tab = this.mode === 'views' ? 'card' : 'form';
    if (this.tabletLayout.tablet()) {
      this.choose(row, tab);
      if (this.layout() === 'detail') {
        this.focusPane();
      }
      return;
    }
    const method = this.preparations().find(
      ({ config }) => config.uuid === row,
    );
    if (method) {
      void this.preparationHelper.editCustomParameters(method, undefined, tab);
    } else {
      void this.router.navigate([row], { relativeTo: this.route });
    }
  }

  /** "Go to template" of the method in the column: the template in its place, at the same tab. */
  protected toTemplate(tab: FieldsTab): void {
    this.choose('template', tab);
    this.focusPane();
  }

  /** Another tab of the page of a bean: its row is the one shown. */
  protected showBeanTab(tab: BeanFieldsTab): void {
    this.chosen.set(BEAN_ROWS[tab]);
  }

  /** From what stands alone back to the overview, at the row that opened it. */
  protected close(): void {
    this.opened.set(false);
    afterNextRender(
      () => {
        const row = this.shownRow();
        if (row) {
          void focusControl(row);
        }
      },
      { injector: this.injector },
    );
  }

  /** The row of what is shown, in the overview. */
  private shownRow(): HTMLElement | null {
    return this.host.nativeElement.querySelector<HTMLElement>(
      `[data-fields="${CSS.escape(this.shown() ?? '')}"]`,
    );
  }

  /** Shows `row` in the column at `tab`; what stands there already stays as it is. */
  private choose(row: string, tab: FieldsTab): void {
    const stands = this.layout() !== 'list' && row === this.shown();
    this.opened.set(true);
    if (stands) {
      return;
    }
    this.tab.set(tab);
    this.chosen.set(row);
    if (this.methods().length > 0) {
      this.analytics.trackEvent(
        PREPARATION_TRACKING.TITLE,
        PREPARATION_TRACKING.ACTIONS.CUSTOM_PARAMETERS,
      );
    }
  }

  private focusPane(): void {
    focusAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector<HTMLElement>(
        'section app-header :is(h1, h2)',
      ),
    );
  }
}
