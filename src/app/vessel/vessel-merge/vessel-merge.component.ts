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

import {
  CheckboxCustomEvent,
  IonButton,
  IonButtons,
  IonCheckbox,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonItem,
  IonList,
  IonRadio,
  IonRadioGroup,
  IonTitle,
  IonToolbar,
  ModalController,
  RadioGroupCustomEvent,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { IVessel } from '../../../interfaces/vessel/iVessel';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { pluralKey } from '../../../stores/core/plural-key';
import { DeepReadonly } from '../../../stores/core/read-only';
import { VesselActionRunner } from '../../../stores/vessels/vessel-action-runner';
import {
  vesselLists,
  vesselSubline,
} from '../../../stores/vessels/vessel-rules';
import { VesselStore } from '../../../stores/vessels/vessel.store';
import { VesselWording } from '../vessel-wording';

type Vessel = DeepReadonly<IVessel>;
type Step = 1 | 2 | 3;

/** Role the wizard closes with once the vessels are merged. */
export const MERGED_ROLE = 'merged';

interface Row {
  readonly uuid: string;
  readonly name: string;
  readonly line: string;
}

/**
 * "Merge vessels", as grinders are merged: the vessel that stays, the
 * vessels that go into it, and a preview with a full backup before anything
 * is written. Their brews then point at the vessel that stays, and they are
 * archived. The way to clean up vessels the update made twice from typos.
 * A full-screen modal on a phone, a centred dialog on a tablet. Each step
 * puts the focus on its question, which says the step.
 */
@Component({
  selector: 'app-vessel-merge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonButton,
    IonButtons,
    IonCheckbox,
    IonContent,
    IonFooter,
    IonHeader,
    IonIcon,
    IonItem,
    IonList,
    IonRadio,
    IonRadioGroup,
    IonTitle,
    IonToolbar,
  ],
  // The steps look like those of merging grinders.
  styleUrl: '../../mill/mill-merge/mill-merge.component.scss',
  template: `
    <ion-header>
      <ion-toolbar class="bq-head">
        <ion-buttons slot="start">
          <ion-button
            [attr.aria-label]="'CLOSE' | translate"
            [disabled]="busy()"
            (click)="close()"
          >
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
        <ion-title>
          <span role="heading" aria-level="1">{{
            'VESSEL.MERGE' | translate
          }}</span>
        </ion-title>
      </ion-toolbar>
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
          <p class="lead">{{ 'VESSEL.MERGE_TARGET_HINT' | translate }}</p>
          <ion-list class="bq-rows" inset>
            <ion-radio-group
              [value]="chosen()"
              [attr.aria-label]="'VESSEL.MERGE_TARGET' | translate"
              (ionChange)="choose($event)"
            >
              @for (row of targets(); track row.uuid) {
                <ion-item>
                  <ion-radio [value]="row.uuid" justify="space-between">
                    <span class="label">{{ row.name }}</span>
                    <span class="hint">{{ row.line }}</span>
                  </ion-radio>
                </ion-item>
              }
            </ion-radio-group>
          </ion-list>
        }
        @case (2) {
          <p class="lead">{{ 'VESSEL.MERGE_SOURCES_HINT' | translate }}</p>
          @for (group of groups(); track group.title) {
            @if (group.title) {
              <h3 class="bq-section-title">{{ group.title | translate }}</h3>
            }
            <ion-list class="bq-rows" inset>
              @for (row of group.rows; track row.uuid) {
                <ion-item>
                  <ion-checkbox
                    justify="start"
                    label-placement="end"
                    [checked]="picked().has(row.uuid)"
                    (ionChange)="tick(row.uuid, $event)"
                  >
                    <span class="label">{{ row.name }}</span>
                    <span class="hint">{{ row.line }}</span>
                  </ion-checkbox>
                </ion-item>
              }
            </ion-list>
          }
          @if (picked().size === 0) {
            <p class="lead">{{ 'MILL_MERGE_PICK_ONE' | translate }}</p>
          }
        }
        @case (3) {
          <ul class="preview">
            @for (line of preview(); track $index) {
              <li>{{ line }}</li>
            }
          </ul>
          <p class="lead">{{ 'MILL_MERGE_BACKUP_NOTE' | translate }}</p>
          <p class="lead" role="status">
            @if (busy()) {
              {{ 'MILL_MERGE_BUSY' | translate }}
            }
          </p>
          @if (failure(); as key) {
            <p class="lead failure" role="alert">{{ key | translate }}</p>
          }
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
export class VesselMergeComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly vesselStore = inject(VesselStore);
  private readonly usage = inject(BrewUsageStore);
  private readonly runner = inject(VesselActionRunner);
  private readonly words = inject(VesselWording);

  /** The vessel the wizard was opened from: preselected to stay. */
  public readonly target = input<string | undefined>(undefined);

  protected readonly step = signal<Step>(1);
  private readonly kept = signal<string | undefined>(undefined);
  protected readonly picked = signal<ReadonlySet<string>>(new Set());
  protected readonly busy = signal(false);
  protected readonly failure = signal<string | undefined>(undefined);

  /** Vessels not being deleted; archived ones only with brews. */
  private readonly lists = computed(() => {
    const hidden = this.runner.hidden();
    const lists = vesselLists(
      this.vesselStore
        .entries()
        .filter((vessel) => !hidden.has(vessel.config.uuid)),
    );
    return {
      open: lists.open,
      archive: lists.archive.filter(
        (vessel) => this.brewCount(vessel.config.uuid) > 0,
      ),
    };
  });

  protected readonly chosen = computed(() => {
    const uuid = this.kept() ?? this.target();
    return this.lists().open.some((vessel) => vessel.config.uuid === uuid)
      ? uuid
      : undefined;
  });
  private readonly main = computed(() =>
    this.lists().open.find((vessel) => vessel.config.uuid === this.chosen()),
  );

  protected readonly targets = computed(() =>
    this.lists().open.map((vessel) => this.row(vessel)),
  );
  protected readonly groups = computed(() => {
    const others = (vessels: readonly Vessel[]) =>
      vessels
        .filter((vessel) => vessel.config.uuid !== this.chosen())
        .map((vessel) => this.row(vessel));
    const lists = this.lists();
    return [
      { title: '', rows: others(lists.open) },
      { title: 'ARCHIVED', rows: others(lists.archive) },
    ].filter((group) => group.rows.length > 0);
  });

  protected readonly question = computed(() => {
    const step = this.step();
    return step === 1
      ? this.words.t('VESSEL.MERGE_Q_TARGET')
      : step === 2
        ? this.words.t('VESSEL.MERGE_Q_SOURCES', {
            name: this.main()?.name ?? '',
          })
        : this.words.t('MILL_MERGE_Q_PREVIEW');
  });

  private readonly sources = computed(() => {
    const picked = this.picked();
    return [...this.lists().open, ...this.lists().archive].filter((vessel) =>
      picked.has(vessel.config.uuid),
    );
  });

  /** What merging does with each vessel that goes. */
  protected readonly preview = computed((): string[] => {
    const main = this.main();
    if (!main || this.step() !== 3) {
      return [];
    }
    return this.sources().flatMap((source) => {
      const brews = this.brewCount(source.config.uuid);
      const names = { source: source.name, name: main.name };
      return [
        ...(brews > 0
          ? [
              this.words.t(
                pluralKey(
                  'VESSEL.MERGE_PREVIEW_BREWS',
                  brews,
                  this.words.language(),
                ),
                { ...names, count: this.words.number(brews) },
              ),
            ]
          : []),
        this.words.t('VESSEL.MERGE_PREVIEW_SOURCE', names),
      ];
    });
  });

  protected readonly canGoOn = computed(() => {
    switch (this.step()) {
      case 1:
        return this.chosen() !== undefined;
      case 2:
        return this.picked().size > 0;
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
          { once: true },
        );
      } else {
        this.focusQuestion();
      }
    });
  }

  /** Opens the wizard; resolves the vessel that stayed once merged. */
  public static async open(
    modalController: ModalController,
    tablet: boolean,
    target?: string,
  ): Promise<string | undefined> {
    const modal = await modalController.create({
      component: VesselMergeComponent,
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
      this.picked.set(new Set());
    }
    this.kept.set(event.detail.value);
  }

  protected tick(uuid: string, event: CheckboxCustomEvent): void {
    const picked = new Set(this.picked());
    if (event.detail.checked) {
      picked.add(uuid);
    } else {
      picked.delete(uuid);
    }
    this.picked.set(picked);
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
    if (main === undefined) {
      return;
    }
    this.busy.set(true);
    this.failure.set(undefined);
    const result = await this.runner.merge(main, [...this.picked()]);
    this.busy.set(false);
    if (result === 'merged') {
      await this.dialog()?.dismiss(main, MERGED_ROLE);
      return;
    }
    this.failure.set(
      result === 'backup' ? 'MILL_MERGE_BACKUP_FAILED' : 'VESSEL.MERGE_FAILED',
    );
  }

  protected async close(): Promise<void> {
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

  private row(vessel: Vessel): Row {
    const brews = this.brewCount(vessel.config.uuid);
    const last = this.words.lastUsed(
      this.usage.byVessel().get(vessel.config.uuid)?.lastBrew,
    );
    return {
      uuid: vessel.config.uuid,
      name: vessel.name,
      line: vesselSubline(
        vessel,
        brews,
        last?.shown,
        this.words.shownWords(),
      ).join(' · '),
    };
  }

  private brewCount(uuid: string): number {
    return this.usage.byVessel().get(uuid)?.brews ?? 0;
  }
}
