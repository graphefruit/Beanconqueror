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
import { toSignal } from '@angular/core/rxjs-interop';

import {
  CheckboxCustomEvent,
  IonButton,
  IonCheckbox,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonItem,
  IonList,
  IonRadio,
  IonRadioGroup,
  IonTextarea,
  ModalController,
  RadioGroupCustomEvent,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import moment from 'moment';
import { map } from 'rxjs';

import { HeaderComponent } from '../../../components/header/header.component';
import { BusyMarkComponent } from '../../../components/ui/busy-mark/busy-mark.component';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { setSheetDismissible } from '../../../components/ui/sheet-head/sheet-head.component';
import { OneLineDirective } from '../../../directive/one-line.directive';
import { IMill } from '../../../interfaces/mill/iMill';
import { revealAfterRender } from '../../../services/a11y/focus-when-shown';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { AppClock } from '../../../stores/core/app-clock';
import { countKey } from '../../../stores/core/count-key';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import { TranslatedText } from '../../../stores/delete-rules';
import { MergeResult } from '../../../stores/equipment-action-runner';
import {
  burrsOf,
  burrUses,
  installedBurr,
} from '../../../stores/mills/burr-rules';
import { grindScaleOf } from '../../../stores/mills/grind-scale';
import {
  mergeChanges,
  unfittingAfterMerge,
  withoutMerged,
} from '../../../stores/mills/merge-rules';
import { MillActionRunner } from '../../../stores/mills/mill-action-runner';
import { lastUsedText } from '../../../stores/mills/mill-card-rules';
import { scaleSummary } from '../../../stores/mills/mill-form-rules';
import { millLists } from '../../../stores/mills/mill-rules';
import { MillStore } from '../../../stores/mills/mill.store';
import { SettingsStore } from '../../../stores/settings/settings.store';

type Mill = DeepReadonly<IMill>;
type Step = 1 | 2 | 3;

/** Role the wizard closes with once the grinders are merged. */
export const MERGED_ROLE = 'merged';

interface Row {
  readonly uuid: string;
  readonly name: string;
  readonly line: string;
  /** Burrs the grinder brings; 0 when it becomes one set of burrs. */
  readonly burrs: number;
}

/**
 * "Merge grinders": entries that are one grinder with other burrs become
 * burrs of a main grinder, in three steps: the main grinder, the entries
 * ticked, and a preview with a full backup before anything is written. A
 * full-screen modal on a phone, a centred dialog on a tablet. Each step
 * puts the focus on its question, which says the step.
 */
@Component({
  selector: 'app-mill-merge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page', '[class.bq-large]': 'large()' },
  imports: [
    BusyMarkComponent,
    OneLineDirective,
    TranslatePipe,
    HeaderComponent,
    IonButton,
    IonCheckbox,
    IonContent,
    IonFooter,
    IonHeader,
    IonIcon,
    IonTextarea,
    IonItem,
    IonList,
    IonRadio,
    IonRadioGroup,
  ],
  styleUrl: './mill-merge.component.scss',
  template: `
    <ion-header>
      <app-header [title]="'MILL_MERGE' | translate">
        <ion-button
          header-slot="start"
          [attr.aria-label]="'CLOSE' | translate"
          [disabled]="busy()"
          (click)="close()"
        >
          <ion-icon slot="icon-only" name="close-outline" aria-hidden="true" />
        </ion-button>
      </app-header>
    </ion-header>
    <ion-content>
      <h2 class="question" tabindex="-1">
        <span class="step">{{
          'MILL_MERGE_STEP' | translate: { step: step() }
        }}</span>
        {{ question() }}
      </h2>
      @switch (step()) {
        @case (1) {
          <p class="lead">{{ 'MILL_MERGE_TARGET_HINT' | translate }}</p>
          <ion-list class="bq-rows" inset>
            <ion-radio-group
              [value]="chosen()"
              [attr.aria-label]="'MILL_MERGE_TARGET' | translate"
              (ionChange)="choose($event)"
            >
              @for (row of targets(); track row.uuid) {
                <ion-item>
                  <ion-radio
                    [value]="row.uuid"
                    justify="start"
                    label-placement="end"
                  >
                    <span class="label">{{ row.name }}</span>
                    <span class="hint">{{ row.line }}</span>
                  </ion-radio>
                </ion-item>
              }
            </ion-radio-group>
          </ion-list>
        }
        @case (2) {
          <p class="lead">{{ 'MILL_MERGE_SOURCES_HINT' | translate }}</p>
          @if (askBaseName()) {
            <div class="bq-card base">
              <ion-textarea
                appOneLine
                labelPlacement="stacked"
                [label]="baseLabel()"
                class="bq-field"
                [value]="baseName()"
                (ionInput)="baseName.set($event.detail.value ?? '')"
              />
            </div>
          }
          @for (group of groups(); track group.title) {
            @if (group.title) {
              <h3 class="bq-section-title">{{ group.title | translate }}</h3>
            }
            <ion-list class="bq-rows" inset>
              @for (row of group.rows; track row.uuid) {
                @let naming = names().has(row.uuid) && row.burrs === 0;
                <ion-item [lines]="naming ? 'none' : undefined">
                  <ion-checkbox
                    justify="start"
                    label-placement="end"
                    [checked]="names().has(row.uuid)"
                    (ionChange)="tick(row, $event)"
                  >
                    <span class="label" [id]="'mill-merge-name-' + row.uuid">{{
                      row.name
                    }}</span>
                    <span class="hint">{{ row.line }}</span>
                  </ion-checkbox>
                </ion-item>
                @if (naming) {
                  <!-- Part of the row above; its grinder describes the field. -->
                  <ion-item class="burr-name">
                    <ion-textarea
                      appOneLine
                      labelPlacement="stacked"
                      [label]="'MILL_MERGE_BURR_NAME' | translate"
                      class="bq-field"
                      [attr.aria-describedby]="'mill-merge-name-' + row.uuid"
                      [value]="names().get(row.uuid)"
                      (ionInput)="rename(row.uuid, $event.detail.value ?? '')"
                    />
                  </ion-item>
                }
              }
            </ion-list>
          }
          @if (names().size === 0) {
            <p class="lead">{{ 'MILL_MERGE_PICK_ONE' | translate }}</p>
          }
        }
        @case (3) {
          <div class="bq-card bq-form-card result">
            <ul role="list" class="preview">
              @for (line of preview(); track $index) {
                <li>{{ line }}</li>
              }
            </ul>
            <p class="lead">{{ 'MILL_MERGE_BACKUP_NOTE' | translate }}</p>
          </div>
          <div class="outcome">
            <div role="status">
              @if (busy()) {
                <p class="bq-card bq-form-card bq-busy-line busy">
                  <app-busy-mark />
                  {{ 'MILL_MERGE_BUSY' | translate }}
                </p>
              }
            </div>
            @if (failure(); as key) {
              <p class="lead failure" role="alert">{{ key | translate }}</p>
            }
          </div>
        }
      }
    </ion-content>
    <ion-footer class="ion-no-border">
      <div class="bq-btnline">
        @if (step() > 1) {
          <ion-button
            class="bq-secondary"
            fill="outline"
            [disabled]="busy()"
            (click)="back()"
            >{{ 'BACK' | translate }}</ion-button
          >
        }
        <ion-button
          class="bq-primary"
          color="accent"
          [disabled]="!canGoOn()"
          (click)="next()"
          >{{ nextLabel() | translate }}</ion-button
        >
      </div>
    </ion-footer>
  `,
})
export class MillMergeComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly translate = inject(TranslateService);
  private readonly today = inject(AppClock).today;
  private readonly millStore = inject(MillStore);
  private readonly usage = inject(BrewUsageStore);
  private readonly runner = inject(MillActionRunner);
  private readonly settings = inject(SettingsStore).settings;

  /** The grinder the wizard was opened from: preselected as main grinder. */
  public readonly target = input<string | undefined>(undefined);

  protected readonly large = largeTextOfApp();
  protected readonly step = signal<Step>(1);
  private readonly picked = signal<string | undefined>(undefined);
  /** The ticked grinders, each with the name of its burrs. */
  protected readonly names = signal<ReadonlyMap<string, string>>(new Map());
  protected readonly baseName = signal(
    this.translate.instant('MILL_BURR_BASE_NAME') as string,
  );
  protected readonly busy = signal(false);
  protected readonly failure = signal<string | undefined>(undefined);

  private readonly language = toSignal(
    this.translate.onLangChange.pipe(map((change) => change.lang)),
    { initialValue: this.translate.getCurrentLang() ?? 'en' },
  );

  /** Grinders that are not being deleted and were not merged before. */
  private readonly mills = computed(() => {
    const hidden = this.runner.hidden();
    return withoutMerged(this.millStore.entries()).filter(
      (mill) => !hidden.has(mill.config.uuid),
    );
  });
  private readonly lists = computed(() => millLists(this.mills()));

  protected readonly chosen = computed(() => {
    const uuid = this.picked() ?? this.target();
    return this.lists().open.some((mill) => mill.config.uuid === uuid)
      ? uuid
      : undefined;
  });
  private readonly main = computed(() =>
    this.lists().open.find((mill) => mill.config.uuid === this.chosen()),
  );

  protected readonly targets = computed(() =>
    this.lists().open.map((mill) => this.row(mill)),
  );
  protected readonly groups = computed(() => {
    const others = (mills: readonly Mill[]) =>
      mills
        .filter((mill) => mill.config.uuid !== this.chosen())
        .map((mill) => this.row(mill));
    const lists = this.lists();
    return [
      { title: '', rows: others(lists.open) },
      { title: 'ARCHIVED', rows: others(lists.archive) },
    ].filter((group) => group.rows.length > 0);
  });

  /** Only a main grinder without burrs names its brews so far. */
  protected readonly askBaseName = computed(
    () =>
      burrsOf(this.main() ?? { config: { uuid: '', unix_timestamp: 0 } })
        .length === 0,
  );
  protected readonly baseLabel = computed(() => {
    const main = this.main();
    const brews = this.brewCount(main);
    return this.say(countKey('MILL_MERGE_BASE_NAME', brews, this.language()), {
      count: this.number(brews),
      name: main?.name ?? '',
    });
  });

  protected readonly question = computed(() => {
    const step = this.step();
    return step === 1
      ? this.t('MILL_MERGE_Q_TARGET')
      : step === 2
        ? this.t('MILL_MERGE_Q_SOURCES', { name: this.main()?.name ?? '' })
        : this.t('MILL_MERGE_Q_PREVIEW');
  });

  private readonly sources = computed(() => {
    const names = this.names();
    return this.mills()
      .filter((mill) => names.has(mill.config.uuid))
      .map((mill) => ({
        mill,
        name: names.get(mill.config.uuid)?.trim() || mill.name,
      }));
  });

  /** The preview, read from the changes merging would write. */
  protected readonly preview = computed((): string[] => {
    const main = this.main();
    const sources = this.sources();
    if (!main || sources.length === 0 || this.step() !== 3) {
      return [];
    }
    const base = this.baseName().trim() || this.t('MILL_BURR_BASE_NAME');
    const stored = sources.flatMap((source) =>
      this.usage.storedBrewsOf('mill', source.mill.config.uuid),
    );
    const changes = mergeChanges(
      main,
      sources,
      base,
      stored,
      Math.floor(Date.now() / 1000),
    );
    const after = [
      ...this.usage.storedBrewsOf('mill', main.config.uuid),
      ...changes.brews,
    ];
    const uses = burrUses(after, changes.target);
    const burrs = burrsOf(changes.target).filter((burr) => !burr.archived);
    const lines = [
      this.t('MILL_MERGE_PREVIEW_BURRS', {
        name: main.name,
        burrs: burrs
          .map((burr) =>
            this.t('MILL_MERGE_PREVIEW_BURR', {
              name: burr.name,
              brews: this.say(
                countKey(
                  'MILL_CARD_SAY_BREWS',
                  uses.get(burr.config.uuid)?.brews ?? 0,
                  this.language(),
                ),
                { count: this.number(uses.get(burr.config.uuid)?.brews ?? 0) },
              ),
            }),
          )
          .join(', '),
      }),
    ];
    for (const source of sources) {
      lines.push(...this.sourceLines(source.mill, main));
    }
    const installed = installedBurr(changes.target);
    if (installed) {
      lines.push(this.t('MILL_BURR_STAYS_INSTALLED', { name: installed.name }));
    }
    lines.push(this.t('MILL_MERGE_PREVIEW_BACK'));
    return lines;
  });

  protected readonly canGoOn = computed(() => {
    switch (this.step()) {
      case 1:
        return this.chosen() !== undefined;
      case 2:
        return this.names().size > 0;
      default:
        return !this.busy();
    }
  });
  protected readonly nextLabel = computed(() =>
    this.step() < 3
      ? 'NEXT'
      : this.failure()
        ? 'MILL_MERGE_RETRY'
        : 'MILL_MERGE_GO',
  );

  public constructor() {
    addIcons({ closeOutline });
    afterNextRender(() => {
      const modal = this.dialog();
      if (modal) {
        modal.addEventListener(
          'ionModalDidPresent',
          () => this.focusQuestion(),
          {
            once: true,
          },
        );
      } else {
        this.focusQuestion();
      }
    });
  }

  /** Opens the wizard; resolves the main grinder once merged. */
  public static async open(
    modalController: ModalController,
    tablet: boolean,
    target?: string,
  ): Promise<string | undefined> {
    const modal = await modalController.create({
      component: MillMergeComponent,
      // A dialog in the middle on a tablet, the whole screen on a phone.
      ...(tablet ? { cssClass: 'bq-sheet' } : {}),
      componentProps: { target },
    });
    await modal.present();
    const { data, role } = await modal.onWillDismiss<string>();
    return role === MERGED_ROLE ? data : undefined;
  }

  protected choose(event: RadioGroupCustomEvent<string>): void {
    if (event.detail.value !== this.chosen()) {
      this.names.set(new Map());
    }
    this.picked.set(event.detail.value);
  }

  protected tick(row: Row, event: CheckboxCustomEvent): void {
    const names = new Map(this.names());
    if (event.detail.checked) {
      names.set(row.uuid, row.name);
    } else {
      names.delete(row.uuid);
    }
    this.names.set(names);
  }

  protected rename(uuid: string, name: string): void {
    this.names.set(new Map(this.names()).set(uuid, name));
  }

  protected back(): void {
    this.failure.set(undefined);
    this.goTo((this.step() - 1) as Step);
  }

  protected async next(): Promise<void> {
    if (!this.canGoOn()) {
      return;
    }
    const step = this.step();
    if (step < 3) {
      this.goTo((step + 1) as Step);
      return;
    }
    const main = this.chosen();
    this.busy.set(true);
    this.failure.set(undefined);
    revealAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector('.busy'),
    );
    // Closed mid-way, the merge would go on with nobody told how it ended.
    setSheetDismissible(this.dialog(), false);
    let result: MergeResult;
    try {
      result = await this.runner.merge(
        main,
        this.sources().map((source) => ({
          uuid: source.mill.config.uuid,
          name: source.name,
        })),
        this.baseName().trim() || this.t('MILL_BURR_BASE_NAME'),
      );
    } finally {
      this.busy.set(false);
      setSheetDismissible(this.dialog(), true);
    }
    if (result === 'merged') {
      await this.dialog()?.dismiss(main, MERGED_ROLE);
      return;
    }
    this.failure.set(
      result === 'backup' ? 'MILL_MERGE_BACKUP_FAILED' : 'MILL_MERGE_FAILED',
    );
  }

  protected async close(): Promise<void> {
    if (this.busy()) {
      return;
    }
    await this.dialog()?.dismiss(undefined, 'cancel');
  }

  private goTo(step: Step): void {
    this.step.set(step);
    afterNextRender(() => this.focusQuestion(), { injector: this.injector });
  }

  private focusQuestion(): void {
    this.host.nativeElement.querySelector<HTMLElement>('.question')?.focus();
  }

  private dialog(): HTMLIonModalElement | null {
    return this.host.nativeElement.closest('ion-modal');
  }

  private row(mill: Mill): Row {
    const brews = this.brewCount(mill);
    const burrs = burrsOf(mill).length;
    const at = this.usage.byMill().get(mill.config.uuid)?.lastBrew?.config as
      { unix_timestamp?: number } | undefined;
    const scale = scaleSummary(grindScaleOf(mill), this.language());
    const last = lastUsedText(
      at?.unix_timestamp,
      this.settings().date_format,
      (key) => this.t(key),
      moment(this.today()),
    );
    return {
      uuid: mill.config.uuid,
      name: mill.name,
      burrs,
      line: [
        this.say(countKey('MILL_CARD_SAY_BREWS', brews, this.language()), {
          count: this.number(brews),
        }),
        last ? this.t('MILL_CARD_SAY_LAST', { date: last }) : '',
        burrs > 0
          ? this.say(
              countKey('MILL_MERGE_BRINGS_BURRS', burrs, this.language()),
              {
                count: this.number(burrs),
              },
            )
          : this.t(scale.key, scale.params),
      ]
        .filter((part) => part !== '')
        .join(' · '),
    };
  }

  /**
   * What merging does with `source`: its brews, its note and scale, and how
   * many of its grind sizes will not fit the scale of `main` (they stay text).
   */
  private sourceLines(source: Mill, main: Mill): string[] {
    const brews = this.brewCount(source);
    const unfitting = unfittingAfterMerge(
      this.usage.storedBrewsOf('mill', source.config.uuid),
      main,
      source,
    );
    const names = { source: source.name, name: main.name };
    return [
      this.say(countKey('MILL_MERGE_PREVIEW_BREWS', brews, this.language()), {
        ...names,
        count: this.number(brews),
      }),
      this.t('MILL_MERGE_PREVIEW_SOURCE', names),
      unfitting > 0
        ? this.say(
            countKey('MILL_MERGE_PREVIEW_FIT', unfitting, this.language()),
            {
              ...names,
              count: this.number(unfitting),
            },
          )
        : '',
    ].filter((line) => line !== '');
  }

  private brewCount(mill: Mill | undefined): number {
    return mill ? (this.usage.byMill().get(mill.config.uuid)?.brews ?? 0) : 0;
  }

  private number(value: number): string {
    return numberText(value, this.language(), { max: 0 });
  }

  private say(text: TranslatedText, params: Record<string, unknown>): string {
    return this.t(text.key, params);
  }

  private t(key: string, params?: Record<string, unknown>): string {
    this.language();
    return this.translate.instant(key, params) as string;
  }
}
