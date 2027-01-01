import {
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
  IonCheckbox,
  IonContent,
  IonFooter,
  IonItem,
  IonList,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { BusyMarkComponent } from '../../../components/ui/busy-mark/busy-mark.component';
import { ButtonHintComponent } from '../../../components/ui/button-hint/button-hint.component';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import {
  setSheetDismissible,
  SheetHeadComponent,
} from '../../../components/ui/sheet-head/sheet-head.component';
import { sheetFrame } from '../../../components/ui/sheet/open-sheet';
import { IVessel } from '../../../interfaces/vessel/iVessel';
import { revealAfterRender } from '../../../services/a11y/focus-when-shown';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { pluralKey } from '../../../stores/core/plural-key';
import { DeepReadonly } from '../../../stores/core/read-only';
import { MergeResult } from '../../../stores/equipment-action-runner';
import { VesselActionRunner } from '../../../stores/vessels/vessel-action-runner';
import {
  vesselLists,
  vesselSubline,
} from '../../../stores/vessels/vessel-rules';
import { VesselStore } from '../../../stores/vessels/vessel.store';
import { VesselWording } from '../vessel-wording';

type Vessel = DeepReadonly<IVessel>;

/** Why vessels were not merged. */
const FAILURES = {
  backup: 'MILL_MERGE_BACKUP_FAILED',
  failed: 'VESSEL.MERGE_FAILED',
} as const satisfies Record<Exclude<MergeResult, 'merged'>, string>;

/** Role the sheet closes with once the vessels are merged. */
export const MERGED_ROLE = 'merged';

interface Row {
  readonly uuid: string;
  readonly name: string;
  readonly line: string;
}

/**
 * "Merge vessels" in one sheet: the vessel it was opened from
 * stays, the others ticked go into it. After a full backup their brews
 * point at the vessel that stays, and they are archived. The way to clean up
 * vessels the update made twice from typos. A dialog on a tablet.
 */
@Component({
  selector: 'app-vessel-merge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonButton,
    IonCheckbox,
    IonContent,
    IonFooter,
    IonItem,
    IonList,
    BusyMarkComponent,
    SheetEdgeComponent,
    SheetHeadComponent,
    ButtonHintComponent,
  ],
  styles: `
    .into,
    .lead,
    .hint {
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }

    /* The room of ×, which goes while it merges, or the lines would break anew. */
    .busy-head {
      padding-inline-end: calc(
        var(--bq-touch-target) + var(--bq-space-1) * 2.5
      );
    }

    .into:not(.lead) {
      margin: 0;
    }

    .question {
      margin: var(--bq-space-2) var(--bq-gutter) 0;
      font-size: var(--bq-type-body);
      font-weight: 600;
    }

    .lead {
      margin: var(--bq-space-1) var(--bq-gutter) var(--bq-space-2);
    }

    /* What merging will do, that it is being done and why it was not stand in one place,
       as high as the longest of them: nothing moves away under the finger. */
    .outcome {
      display: grid;
      margin: var(--bq-space-1) var(--bq-gutter) var(--bq-space-2);

      > :is(.lead, .room) {
        grid-area: 1 / 1;
        min-width: 0;
      }

      .lead,
      p {
        margin: 0;
      }
    }

    .room {
      visibility: hidden;
    }

    /* The place of the turning bean. */
    .mark {
      flex: none;
      inline-size: 1.375rem;
      block-size: 1.375rem;
    }

    .lead.failure {
      color: var(--ion-color-danger);
    }

    .label,
    .hint {
      display: block;
    }

    ion-checkbox::part(label) {
      white-space: normal;
    }

    ion-footer .bq-btnline {
      flex-direction: column;
      align-items: stretch;
      padding: var(--bq-space-2) var(--bq-gutter);

      .lead {
        margin: 0;
      }
    }
  `,
  template: `
    <app-sheet-head
      [title]="'VESSEL.MERGE' | translate"
      [class.busy-head]="busy()"
      [closable]="!busy()"
      (closed)="close()"
    >
      @if (!large()) {
        <p class="into">{{ into() }}</p>
      }
    </app-sheet-head>
    <ion-content>
      <app-sheet-edge />
      <!-- At large text a long name and the note would leave no room for the list
           between them, so they roll with it. -->
      @if (large()) {
        <p class="lead into">{{ into() }}</p>
      }
      <h2 id="vessel-merge-sources" class="question">{{ question() }}</h2>
      <p class="lead">{{ 'VESSEL.MERGE_SOURCES_HINT' | translate }}</p>
      <ion-list
        class="bq-rows"
        inset
        role="group"
        aria-labelledby="vessel-merge-sources"
      >
        @for (row of rows(); track row.uuid) {
          <ion-item>
            <ion-checkbox
              justify="start"
              label-placement="end"
              [checked]="picked().has(row.uuid)"
              [disabled]="busy()"
              (ionChange)="tick(row.uuid, $event)"
            >
              <span class="label">{{ row.name }}</span>
              <span class="hint">{{ row.line }}</span>
            </ion-checkbox>
          </ion-item>
        }
      </ion-list>
      <div class="outcome">
        <div class="lead preview" role="status">
          @if (busy()) {
            <p class="bq-busy-line busy">
              <app-busy-mark />
              {{ 'MILL_MERGE_BUSY' | translate }}
            </p>
          } @else if (!failure()) {
            {{ status() }}
          }
        </div>
        @if (failure(); as key) {
          <p class="lead failure" role="alert">{{ key | translate }}</p>
        }
        <p class="bq-busy-line room">
          <span class="mark"></span>{{ 'MILL_MERGE_BUSY' | translate }}
        </p>
        <p class="lead room">{{ longestStatus() }}</p>
        <p class="lead room">{{ FAILURES.backup | translate }}</p>
        <p class="lead room">{{ FAILURES.failed | translate }}</p>
      </div>
      @if (large()) {
        <p class="lead note">{{ 'VESSEL.MERGE_NOTE' | translate }}</p>
      }
    </ion-content>
    <ion-footer class="ion-no-border">
      <div class="bq-btnline">
        @if (!large()) {
          <app-button-hint
            class="lead"
            button="vessel-merge-go"
            [text]="'VESSEL.MERGE_NOTE' | translate"
          />
        }
        <ion-button
          id="vessel-merge-go"
          class="bq-primary"
          color="accent"
          expand="block"
          [disabled]="picked().size === 0 || busy()"
          (click)="merge()"
          >{{ goLabel() | translate }}</ion-button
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

  /** The vessel the sheet was opened from: it stays. */
  public readonly target = input.required<string>();

  protected readonly FAILURES = FAILURES;
  protected readonly large = largeTextOfApp();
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

  private readonly main = computed(() =>
    this.lists().open.find((vessel) => vessel.config.uuid === this.target()),
  );

  /** "Carafe · 238 g" below the title. */
  protected readonly into = computed(() => {
    const label = this.words.label(this.main() ?? {});
    return [label.name, label.weight].filter((part) => part !== '').join(' · ');
  });

  protected readonly question = computed(() =>
    this.words.t('VESSEL.MERGE_Q_SOURCES', { name: this.main()?.name ?? '' }),
  );

  /** The others to tick; archived ones last, said so in their line. */
  protected readonly rows = computed((): Row[] => {
    const others = (vessels: readonly Vessel[]) =>
      vessels.filter((vessel) => vessel.config.uuid !== this.target());
    const archived = this.words.t('MILL_CARD_SAY_ARCHIVED');
    return [
      ...others(this.lists().open).map((vessel) => this.row(vessel)),
      ...others(this.lists().archive).map((vessel) => {
        const row = this.row(vessel);
        return {
          ...row,
          line: [row.line, archived].filter((part) => part !== '').join(' · '),
        };
      }),
    ];
  });

  protected readonly status = computed(() => this.statusOf([...this.picked()]));
  /** Its room is there before anything is ticked. */
  protected readonly longestStatus = computed(() =>
    this.statusOf(this.rows().map((row) => row.uuid)),
  );

  protected readonly goLabel = computed(() =>
    this.failure() ? 'MILL_MERGE_RETRY' : 'VESSEL.MERGE_GO',
  );

  /**
   * Opens the sheet, named `title`, with the focus on its title; resolves
   * the vessel that stayed once merged. The focus goes back where it was
   * when it closes (Ionic).
   */
  public static async open(
    modalController: ModalController,
    tablet: boolean,
    target: string,
    title: string,
  ): Promise<string | undefined> {
    const modal = await modalController.create({
      component: VesselMergeComponent,
      cssClass: 'bq-sheet',
      ...sheetFrame(tablet),
      componentProps: { target },
      htmlAttributes: { 'aria-label': title },
    });
    await modal.present();
    modal.querySelector<HTMLElement>('h1')?.focus();
    const { data, role } = await modal.onWillDismiss<string>();
    return role === MERGED_ROLE ? data : undefined;
  }

  protected tick(uuid: string, event: CheckboxCustomEvent): void {
    const picked = new Set(this.picked());
    if (event.detail.checked) {
      picked.add(uuid);
    } else {
      picked.delete(uuid);
    }
    this.picked.set(picked);
    // That was about what was ticked before.
    this.failure.set(undefined);
  }

  protected async merge(): Promise<void> {
    if (this.picked().size === 0 || this.busy()) {
      return;
    }
    const target = this.target();
    this.busy.set(true);
    this.failure.set(undefined);
    revealAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector('.busy'),
    );
    // Closed mid-way, the merge would go on with nobody told how it ended.
    setSheetDismissible(this.dialog(), false);
    let result: MergeResult;
    try {
      result = await this.runner.merge(target, [...this.picked()]);
    } finally {
      this.busy.set(false);
      setSheetDismissible(this.dialog(), true);
    }
    if (result === 'merged') {
      await this.dialog()?.dismiss(target, MERGED_ROLE);
      return;
    }
    this.failure.set(FAILURES[result]);
  }

  protected async close(): Promise<void> {
    if (this.busy()) {
      return;
    }
    await this.dialog()?.dismiss(undefined, 'cancel');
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

  /** "4 brews get “Carafe”." */
  private statusOf(picked: readonly string[]): string {
    if (picked.length === 0) {
      return '';
    }
    const brews = picked.reduce((sum, uuid) => sum + this.brewCount(uuid), 0);
    return this.words.t(
      pluralKey('VESSEL.MERGE_PREVIEW_BREWS', brews, this.words.language()),
      { count: this.words.number(brews), name: this.main()?.name ?? '' },
    );
  }

  private brewCount(uuid: string): number {
    return this.usage.byVessel().get(uuid)?.brews ?? 0;
  }
}
