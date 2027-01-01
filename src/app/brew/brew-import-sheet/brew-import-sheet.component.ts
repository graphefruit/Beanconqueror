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
  OnInit,
  signal,
  viewChild,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonFooter,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonSpinner,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronBackOutline, downloadOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { leadUpInSheet } from '../../../classes/angular/lead-one-level-up';
import { GraphDisplayCardComponent } from '../../../components/graph-display-card/graph-display-card.component';
import { BusyMarkComponent } from '../../../components/ui/busy-mark/busy-mark.component';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { CHOSEN_ROLE } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { RestBarComponent } from '../../../components/ui/rest-bar/rest-bar.component';
import { SentenceComponent } from '../../../components/ui/sentence/sentence.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import {
  SheetKey,
  SheetKeysComponent,
} from '../../../components/ui/sheet-keys/sheet-keys.component';
import { HeldKeyDirective } from '../../../directive/held-key.directive';
import { sentenceOf } from '../../../interfaces/i18n/sentence';
import {
  findShotBean,
  shotClock,
  shotDayGroups,
  ShotImport,
  ShotImportBean,
  ShotImportBrew,
  shotImportFormat,
  shotImportRows,
  shotTimeOfDay,
} from '../../../stores/brews/shot-import-rules';
import { AppClock } from '../../../stores/core/app-clock';
import { languageTag, numberText } from '../../../stores/core/number-text';
import { ShotEntry, ShotLoader, ShotPage } from './shot-loaders';

/** What the sheet hands back on "Take over". */
export interface ShotImportChoice {
  readonly shot: ShotImport;
  /** The open bean the machine names, or the name of a bean to add. */
  readonly bean?: { readonly uuid: string } | { readonly add: string };
}

/** A text and its parameters, translated in the template. */
interface Text {
  readonly key: string;
  readonly params?: object;
}

interface ListRow {
  readonly entry: ShotEntry;
  readonly title: string;
  readonly detail: string;
  readonly importedBefore: boolean;
}

/**
 * "Import brew": one sheet for the Meticulous, the GaggiMate and the
 * Gaggiuino. Step 1 lists the shots of the machine by day, step 2 ("Taken
 * over") shows what the brew takes over and what it replaces, with the
 * questions for a missing bean and a shot imported before as rows instead
 * of alerts. "Take over" closes the sheet with the shot (role `choose`).
 */
@Component({
  selector: 'app-brew-import-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SheetEdgeComponent,
    SheetHeadComponent,
    SheetKeysComponent,
    TranslatePipe,
    GraphDisplayCardComponent,
    IonButton,
    IonContent,
    IonFooter,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonSpinner,
    BusyMarkComponent,
    HeldKeyDirective,
    RestBarComponent,
    SentenceComponent,
  ],
  host: { class: 'bq-page', '[class.large-text]': 'largeText()' },
  styleUrl: './brew-import-sheet.component.scss',
  templateUrl: './brew-import-sheet.component.html',
})
export class BrewImportSheetComponent implements OnInit {
  private readonly translate = inject(TranslateService);
  private readonly today = inject(AppClock).today;
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly injector = inject(Injector);

  public readonly loader = input.required<ShotLoader>();
  /** Whether a brew holds this shot already. */
  public readonly importedBefore = input<
    (_entry: Pick<ShotEntry, 'id' | 'timestamp'>) => boolean
  >(() => false);
  /** "Ask for duplicates" of the machine: a shot imported before asks again. */
  public readonly askDuplicates = input(true);
  /** The values of the brew, to say what the import replaces. */
  public readonly brew = input<ShotImportBrew>({});
  /** The open beans and the bean of the brew, by name. */
  public readonly beans = input<readonly ShotImportBean[]>([]);
  public readonly currentBean = input('');
  /** The brew takes the bean of the machine (not with several beans). */
  public readonly beanTaken = input(true);
  /** "Ask for a missing bean" of the machine. */
  public readonly askBeanAdd = input(true);

  protected readonly step = signal<'list' | 'shot'>('list');
  protected readonly listState = signal<'loading' | 'ready' | 'error'>(
    'loading',
  );
  /** How many are loaded; only a machine that gives its shots one by one says so. */
  private readonly progress = signal({ current: 0, total: 0 });
  /** From 0 to 1; undefined as long as no number is known. */
  protected readonly share = computed(() => {
    const { current, total } = this.progress();
    return total > 0 ? current / total : undefined;
  });
  protected readonly loadingText = computed(() => {
    const { current, total } = this.progress();
    const text = (key: string, params?: object) =>
      this.translate.instant(key, params) as string;
    const figure = (count: number) => ({
      number: numberText(count, this.lang(), { max: 0 }),
      unit: '',
    });
    return total > 0
      ? sentenceOf(text, 'SHOT_IMPORT.LOADING_COUNT', {
          current: figure(current),
          total: figure(total),
        })
      : text('SHOT_IMPORT.LOADING');
  });
  protected readonly largeText = largeTextOfApp();
  private readonly entries = signal<readonly ShotEntry[]>([]);
  protected readonly more = signal<(() => Promise<ShotPage>) | undefined>(
    undefined,
  );
  protected readonly loadingMore = signal(false);
  protected readonly problem = signal<Text | undefined>(undefined);
  private cancelled = false;

  protected readonly chosen = signal<ShotEntry | undefined>(undefined);
  protected readonly shot = signal<ShotImport | undefined>(undefined);
  protected readonly shotState = signal<'loading' | 'ready' | 'error'>(
    'loading',
  );
  /** "Add" was chosen for a missing bean; else the bean of the brew stays. */
  protected readonly addBean = signal(false);

  private readonly head = viewChild.required(SheetHeadComponent);

  protected readonly title = computed(() =>
    this.step() === 'list' ? 'SHOT_IMPORT.TITLE' : 'SHOT_IMPORT.TAKEN_OVER',
  );
  protected readonly subtitle = computed(() => {
    const chosen = this.chosen();
    return this.step() === 'shot' && chosen
      ? this.rowTitle(chosen)
      : this.loader().machine;
  });

  protected readonly groups = computed(() => {
    const isImported = this.importedBefore();
    return shotDayGroups(this.entries(), new Date(this.today())).map(
      (group, index) => ({
        key: `${group.day}-${index}`,
        title: this.dayTitle(group.day, group.date),
        rows: group.shots.map((entry): ListRow => ({
          entry,
          title: this.rowTitle(entry),
          detail: this.rowDetail(entry.ms, entry.weight),
          importedBefore: isImported(entry),
        })),
      }),
    );
  });

  protected readonly duplicate = computed(() => {
    const chosen = this.chosen();
    return !!chosen && this.importedBefore()(chosen);
  });

  /** The bean the machine names: found, missing (with the question) or none. */
  protected readonly bean = computed(() => {
    const name = this.shot()?.beanName;
    if (!name || !this.beanTaken()) {
      return undefined;
    }
    const found = findShotBean(this.beans(), name);
    if (found) {
      return { found, name };
    }
    return this.askBeanAdd() ? { found: undefined, name } : undefined;
  });

  protected readonly rows = computed(() => {
    const shot = this.shot();
    return shot ? shotImportRows(shot, this.brew(), this.format()) : [];
  });

  protected readonly keys = computed((): SheetKey<'take'>[] => [
    {
      press: 'take',
      text: this.translate.instant(
        this.duplicate() && this.askDuplicates()
          ? 'SHOT_IMPORT.IMPORT_ANYWAY'
          : 'SHOT_IMPORT.TAKE_OVER',
      ) as string,
      isMain: true,
      isWaiting: !this.shot(),
    },
  ]);

  public constructor() {
    addIcons({ chevronBackOutline, downloadOutline });
    inject(DestroyRef).onDestroy(() => (this.cancelled = true));
    leadUpInSheet(
      () => this.step() === 'shot',
      () => this.back(),
    );
  }

  public ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.cancelled = false;
    this.listState.set('loading');
    this.problem.set(undefined);
    this.progress.set({ current: 0, total: 0 });
    try {
      const page = await this.loader().list(
        (current, total) => this.progress.set({ current, total }),
        () => this.cancelled,
      );
      this.entries.set(page.entries);
      this.more.set(page.more);
      this.problem.set(page.problem);
      this.listState.set(page.problem ? 'error' : 'ready');
    } catch {
      this.problem.set({ key: this.loader().unreachableKey });
      this.listState.set('error');
    }
  }

  /** "Cancel" while loading: the list shows what was loaded so far. */
  protected cancel(): void {
    this.cancelled = true;
  }

  protected async loadMore(): Promise<void> {
    const more = this.more();
    if (!more || this.loadingMore()) {
      return;
    }
    this.loadingMore.set(true);
    try {
      const page = await more();
      const known = new Set(this.entries().map((entry) => entry.id));
      const added = page.entries.filter((entry) => !known.has(entry.id));
      this.entries.update((entries) => [...entries, ...added]);
      this.more.set(added.length > 0 ? page.more : undefined);
    } catch {
      // The button stays: a tap tries again.
    } finally {
      this.loadingMore.set(false);
    }
  }

  protected async choose(entry: ShotEntry): Promise<void> {
    this.chosen.set(entry);
    this.shot.set(undefined);
    this.addBean.set(false);
    this.step.set('shot');
    this.focusHeading();
    this.shotState.set('loading');
    try {
      const shot = await entry.load();
      if (this.chosen() === entry) {
        this.shot.set(shot);
        this.shotState.set('ready');
      }
    } catch {
      if (this.chosen() === entry) {
        this.shotState.set('error');
      }
    }
  }

  protected back(): void {
    this.chosen.set(undefined);
    this.shot.set(undefined);
    this.step.set('list');
    this.focusHeading();
  }

  protected takeOver(): void {
    const shot = this.shot();
    if (!shot) {
      return;
    }
    const bean = this.bean();
    const choice: ShotImportChoice = {
      shot,
      ...(bean?.found
        ? { bean: { uuid: bean.found.uuid } }
        : bean && this.addBean()
          ? { bean: { add: bean.name } }
          : {}),
    };
    void this.dismiss(choice, CHOSEN_ROLE);
  }

  protected dismiss(data: ShotImportChoice | undefined, role: string): void {
    this.cancelled = true;
    const modal = (this.host.nativeElement as HTMLElement).closest('ion-modal');
    void modal?.dismiss(data, role);
  }

  /** After a step changes, the screen reader starts at its title. */
  private focusHeading(): void {
    afterNextRender(() => this.head().focus(), {
      injector: this.injector,
    });
  }

  private lang(): string {
    return this.translate.getCurrentLang() ?? 'en';
  }

  private format() {
    return shotImportFormat(this.lang());
  }

  /** "8:12 · Classic 9 bar"; without a time only the profile. */
  private rowTitle(entry: Pick<ShotEntry, 'timestamp' | 'profile'>): string {
    return [shotTimeOfDay(entry.timestamp, this.lang()), entry.profile]
      .filter((part) => part !== '')
      .join(' · ');
  }

  /** "0:31 · 36,2 g", as far as the list knows them. */
  private rowDetail(
    ms: number | undefined,
    weight: number | undefined,
  ): string {
    return [
      ms > 0 ? shotClock(ms) : '',
      weight > 0 ? `${this.format().number(weight, 1)} g` : '',
    ]
      .filter((part) => part !== '')
      .join(' · ');
  }

  /** "Today · Sun, 6 Dec", "Fri, 4 Dec". */
  private dayTitle(day: string, date: Date | undefined): string {
    if (!date) {
      return '';
    }
    const named = new Intl.DateTimeFormat(languageTag(this.lang()), {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }).format(date);
    if (day === 'today' || day === 'yesterday') {
      const word = this.translate.instant(
        day === 'today' ? 'TODAY' : 'YESTERDAY',
      ) as string;
      return `${word} · ${named}`;
    }
    return named;
  }
}
