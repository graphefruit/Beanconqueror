import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonIcon,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline, optionsOutline, warningOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { Brew } from '../../../../classes/brew/brew';
import type { BrewFlow } from '../../../../classes/brew/brewFlow';
import { BrewShareComponent } from '../../../../components/brew-share/brew-share.component';
import { BrewGraphViewComponent } from '../../../../components/brews/graph/brew-graph-view/brew-graph-view.component';
import { brewMarksIn } from '../../../../components/brews/graph/brew-marks';
import { FlowProfileReader } from '../../../../components/brews/graph/flow-profile-reader.service';
import {
  NO_REFERENCE,
  ReferenceChoiceSheetComponent,
} from '../../../../components/brews/reference-choice/reference-choice-sheet.component';
import { BusyMarkComponent } from '../../../../components/ui/busy-mark/busy-mark.component';
import { addShareIcon, SHARE_ICON } from '../../../../components/ui/share-icon';
import { openSheet } from '../../../../components/ui/sheet/open-sheet';
import GRAPH_TRACKING from '../../../../data/tracking/graphTracking';
import { REFERENCE_GRAPH_TYPE } from '../../../../enums/brews/referenceGraphType';
import type { IBrew } from '../../../../interfaces/brew/iBrew';
import type { IGraph } from '../../../../interfaces/graph/iGraph';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { focusAfterRender } from '../../../../services/a11y/focus-when-shown';
import { BrewBeanNames } from '../../../../services/brewBeanNames/brew-bean-names';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIGraphHelper } from '../../../../services/uiGraphHelper';
import { UIGraphStorage } from '../../../../services/uiGraphStorage.service';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { beanUuidsOfBrew } from '../../../../stores/brews/brew-bean-rules';
import { settingsDay, timeText } from '../../../../stores/core/value-text';
import {
  referenceKey,
  referenceOf,
} from '../../../../stores/graphs/reference-choice-rules';
import {
  LiveViewSheetComponent,
  type LiveViewControls,
} from '../../../brew/brew-flow/live-view-sheet.component';

/** Title and the parts of the line below it. */
interface GraphHead {
  readonly title: string;
  readonly parts: readonly string[];
}

/**
 * The large graph of a stored graph, of a brew with its reference brew, or of
 * flow data not stored yet. It opens calm, with the names at the line ends;
 * "Values" shows the cursor with the values bar, "View" the sheet of the
 * lines, "Share" (only for a brew) the share sheet of the brew. A missing or
 * broken file shows a hint.
 */
@Component({
  selector: 'app-graph-detail',
  templateUrl: './graph-detail.component.html',
  styleUrls: ['./graph-detail.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonButton,
    IonContent,
    IonIcon,
    BusyMarkComponent,
    BrewGraphViewComponent,
  ],
})
export class GraphDetailComponent implements OnInit {
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly reader = inject(FlowProfileReader);
  private readonly modalController = inject(ModalController);
  private readonly translate = inject(TranslateService);
  private readonly announcer = inject(Announcer);
  private readonly beanNames = inject(BrewBeanNames);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly platform = inject(Platform);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly uiGraphHelper = inject(UIGraphHelper);
  private readonly uiGraphStorage = inject(UIGraphStorage);
  private readonly uiBrewStorage = inject(UIBrewStorage);

  public static COMPONENT_ID = 'graph-detail';

  public readonly graph = input<IGraph>();
  public readonly brew = input<IBrew>();
  public readonly flowProfileData = input<BrewFlow>();

  protected readonly loading = signal(true);
  protected readonly flow = signal<BrewFlow | null>(null);
  protected readonly reference = signal<BrewFlow | null>(null);
  protected readonly referenceMissing = signal(false);
  protected readonly values = signal(false);
  protected readonly shareIcon = SHARE_ICON;
  /**
   * The reference chosen here to look at, never saved: its key, and its
   * name for the line below the head. Undefined while the stored one shows.
   */
  protected readonly viewed = signal<
    { readonly key: string; readonly name: string } | undefined
  >(undefined);
  private readonly view = viewChild(BrewGraphViewComponent);
  /** Closed while a file was still read. */
  private closed = false;

  /** A brew the app opened; its marks, title and share sheet come from it. */
  private readonly appBrew = computed(() => {
    const brew = this.brew();
    return brew instanceof Brew ? brew : undefined;
  });
  /** The marks of a brew the app opened; a stored graph has none. */
  protected readonly marks = computed(() => {
    const brew = this.appBrew();
    return brew ? brewMarksIn(this.translate, brew) : [];
  });
  protected readonly head = computed((): GraphHead => {
    const brew = this.appBrew();
    const graph = this.graph();
    if (brew) {
      return {
        title: this.beanNames.view(brew).name || this.t('BREW_CARD_NO_BEAN'),
        parts: [
          this.when(brew.config.unix_timestamp, true),
          brew.getPreparation()?.name ?? '',
        ].filter((part) => !!part),
      };
    }
    if (graph) {
      return {
        title: graph.name,
        parts: [
          this.t('GRAPH_REFERENCE_CURVE'),
          this.when(graph.config?.unix_timestamp, false),
        ].filter((part) => !!part),
      };
    }
    return { title: this.t('A11Y.FLOW_PROFILE_GRAPH'), parts: [] };
  });
  /** What "Choose reference curve" in "View" says is shown now. */
  private readonly referenceValue = computed((): string => {
    const viewed = this.viewed();
    if (viewed) {
      return viewed.key === NO_REFERENCE
        ? this.t('GRAPH_NONE')
        : String(
            this.translate.instant('GRAPH_REFERENCE_VIEWED_VALUE', {
              name: viewed.name,
            }),
          );
    }
    if (this.referenceMissing()) {
      return this.t('GRAPH_REFERENCE_UNREADABLE');
    }
    if (!this.reference()) {
      return this.t('GRAPH_NONE');
    }
    return this.storedReferenceName() || this.t('GRAPH_REFERENCE_CURVE');
  });
  /** Only a brew is shared, never a stored graph or a shot of the barista mode. */
  protected readonly shareable = computed(
    () => !!this.appBrew() && !!this.flow(),
  );

  constructor() {
    addIcons({
      closeOutline,
      optionsOutline,
      warningOutline,
    });
    addShareIcon();
    inject(DestroyRef).onDestroy(() => {
      this.closed = true;
      this.announcer.announce(this.t('GRAPH_FULLSCREEN_CLOSED'));
    });
  }

  public ngOnInit(): void {
    this.uiAnalytics.trackEvent(
      GRAPH_TRACKING.TITLE,
      GRAPH_TRACKING.ACTIONS.DETAIL,
    );
    this.announcer.announce(this.t('GRAPH_FULLSCREEN_OPENED'));
    void this.load();
  }

  public dismiss(): void {
    void this.modalController.dismiss(
      { dismissed: true },
      undefined,
      GraphDetailComponent.COMPONENT_ID,
    );
  }

  /** "Values": shown, the slider takes the focus. */
  protected toggleValues(): void {
    this.values.update((shown) => !shown);
    if (this.values()) {
      this.focus('app-brew-graph-view ion-range');
    }
  }

  /** The × of the values bar: back on "Values". */
  protected valuesHidden(): void {
    this.announcer.announce(this.t('GRAPH_VALUES_HIDDEN'));
    this.focus('.head .values-toggle');
  }

  /**
   * The sheet "View" with the lines of the graph as boxes; back from the
   * choice of a reference curve, the focus is on its line.
   */
  protected async openView(back = false): Promise<void> {
    const view = this.view();
    if (!view) {
      return;
    }
    const controls: LiveViewControls = {
      curves: view.curves,
      toggleCurve: (key) => view.toggleCurve(key),
      chooseReference: () => void this.chooseReference(),
      reference: this.referenceValue,
      referenceFirst: true,
    };
    await openSheet(this.modalController, {
      component: LiveViewSheetComponent,
      props: { controls },
      tablet: this.platform.is('tablet'),
      label: this.t('LIVE.VIEW'),
      seeThrough: true,
      focus: back,
    });
  }

  /**
   * "Choose reference curve" from "View", only to look at: the curve shows
   * behind this one, nothing is saved. "Add" opens the form of a new curve.
   * The focus goes back to "View".
   */
  private async chooseReference(): Promise<void> {
    const brew = this.brew();
    const chosen = await ReferenceChoiceSheetComponent.open(
      this.modalController,
      this.platform.is('tablet'),
      {
        for: brew
          ? {
              uuid: brew.config.uuid,
              beans: beanUuidsOfBrew(brew),
              methodId: brew.method_of_preparation,
            }
          : undefined,
        current:
          this.viewed()?.key ?? referenceKey(brew?.reference_flow_profile),
        viewOnly: true,
        fromView: true,
      },
    );
    if (chosen?.role === 'back') {
      await this.openView(true);
      return;
    }
    if (chosen?.role === 'add') {
      await this.uiGraphHelper.addGraph();
    } else if (chosen?.role === 'chosen') {
      await this.showReference(chosen.key, chosen.name);
    }
    this.focus('.head .view');
  }

  /** Shows the curve of `key` as reference; "None" shows none. */
  private async showReference(key: string, name: string): Promise<void> {
    if (key === NO_REFERENCE) {
      this.reference.set(null);
      this.referenceMissing.set(false);
      this.viewed.set({ key, name: '' });
      return;
    }
    const path = this.reader.referencePath(referenceOf(key));
    const flow = path ? await this.reader.read(path) : null;
    this.reference.set(flow);
    this.referenceMissing.set(flow === null);
    this.viewed.set({ key, name });
  }

  /** The name of the reference the brew was saved with, as far as it is still stored. */
  private storedReferenceName(): string {
    const stored = this.brew()?.reference_flow_profile;
    switch (stored?.type) {
      case REFERENCE_GRAPH_TYPE.GRAPH:
        return this.uiGraphStorage.getEntryByUUID(stored.uuid)?.name ?? '';
      case REFERENCE_GRAPH_TYPE.BREW: {
        const brew = this.uiBrewStorage.getEntryByUUID(stored.uuid);
        return brew ? this.beanNames.view(brew).name : '';
      }
      default:
        return '';
    }
  }

  protected async share(): Promise<void> {
    const brew = this.appBrew();
    if (brew) {
      await BrewShareComponent.open(
        this.modalController,
        brew,
        this.platform.is('tablet'),
      );
    }
  }

  private focus(selector: string): void {
    if (this.closed) {
      return;
    }
    focusAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector<HTMLElement>(selector),
    );
  }

  /** Day and, for a brew, time of day as the settings write them. */
  private when(at: number | undefined, withTime: boolean): string {
    if (!at) {
      return '';
    }
    const day = settingsDay(
      at,
      this.uiSettingsStorage.getSettings().date_format,
    );
    const time = withTime ? timeText(at, this.language()) : '';
    return [day, time].filter((part) => !!part).join(' ');
  }

  private language(): string {
    return this.translate.getCurrentLang() ?? 'en';
  }

  private t(key: string): string {
    return String(this.translate.instant(key));
  }

  private async load(): Promise<void> {
    const graph = this.graph();
    const brew = this.brew();
    if (graph) {
      this.flow.set(await this.reader.read(graph.flow_profile));
    } else if (brew) {
      this.flow.set(await this.reader.read(brew.flow_profile));
      const reference = await this.reader.readReference(brew);
      this.reference.set(reference.flow);
      this.referenceMissing.set(reference.missing);
    } else {
      this.flow.set(this.flowProfileData() ?? null);
    }
    this.loading.set(false);
    this.focus('.head h1');
  }
}
