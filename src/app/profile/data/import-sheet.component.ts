import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonTitle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline, refreshOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import { setSheetDismissible } from '../../../components/ui/sheet-head/sheet-head.component';
import { StepListComponent } from '../../../components/ui/step-list/step-list.component';
import { PluralKeyPipe } from '../../../pipes/plural-key';
import { Announcer } from '../../../services/a11y/announcer.service';
import { describeError } from '../../../services/describe-error';
import { ImportOutcome } from '../../../stores/settings/backup-commands';
import {
  ImportProgress,
  progressDue,
} from '../../../stores/settings/folder-import-rules';
import {
  BackupDay,
  backupDay,
  backupHintKey,
  DataSummary,
  ImportStep,
  importSteps,
  nothingChanged,
  olderFileWarning,
  stepOfPhase,
  StepState,
  stepStates,
  SUMMARY_COLLECTIONS,
} from '../../../stores/settings/import-sheet-rules';

export const IMPORT_SHEET_ID = 'import-sheet';

/** Runs the import and tells its progress; never rejects (BackupCommands). */
export type ImportRun = (
  onProgress: (progress: ImportProgress) => void,
) => Promise<ImportOutcome>;

/**
 * How the sheet was closed: the outcome of an import that ran, and whether
 * the user wants the data from before the import back.
 */
export interface ImportSheetResult {
  readonly outcome?: ImportOutcome;
  readonly restore?: boolean;
}

export const STEP_KEYS: Readonly<Record<ImportStep, string>> = {
  folder: 'DATA_BACKUP.STEP_FOLDER',
  backup: 'DATA_BACKUP.STEP_BACKUP',
  replace: 'DATA_BACKUP.STEP_REPLACE',
  files: 'DATA_BACKUP.STEP_FILES',
};

export const STATE_KEYS: Readonly<Record<StepState, string>> = {
  waiting: 'DATA_BACKUP.IMPORT_STEP_STATE_WAITING',
  running: 'DATA_BACKUP.IMPORT_STEP_STATE_RUNNING',
  done: 'DATA_BACKUP.IMPORT_STEP_STATE_DONE',
  failed: 'DATA_BACKUP.IMPORT_STEP_STATE_FAILED',
  notRun: 'DATA_BACKUP.IMPORT_STEP_STATE_NOT_RUN',
};

/** Days said by name in the comparison; other days show their date. */
const DAY_KEYS: Partial<Record<BackupDay, string>> = {
  today: 'TODAY',
  yesterday: 'DATA_BACKUP.YESTERDAY',
};

type Phase = 'confirm' | 'running' | 'done' | 'failed';

/**
 * Time from moving the focus to the title until a failure is said. The screen
 * reader reads the focused title first; a message written at the same moment
 * is cut off by it.
 */
export const FAILURE_AFTER_FOCUS_MS = 600;

/**
 * Replacing all data with a backup (K5-09). First it compares the device and
 * the file and warns when the file is older; "Back up and replace" then runs
 * the import through `run`, which saves the current data first and stops
 * without a change when that fails. While it replaces, the sheet cannot be
 * closed. Each step is announced once; the title takes the focus when the
 * import starts, and again when it is done or failed.
 */
@Component({
  selector: 'app-import-sheet',
  templateUrl: './import-sheet.component.html',
  styleUrl: './import-sheet.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    PluralKeyPipe,
    TranslatePipe,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonButton,
    IonIcon,
    IonTitle,
    IonContent,
    StepListComponent,
  ],
})
export class ImportSheetComponent {
  private readonly modalController = inject(ModalController);
  private readonly announcer = inject(Announcer);
  private readonly translate = inject(TranslateService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Focus and announcements still due; they end with the sheet. */
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

  // Set through the componentProps of the modal.
  public readonly file = input.required<DataSummary>();
  public readonly device = input.required<DataSummary>();
  public readonly fromFolder = input(false);
  /** Whether the current data is saved first; not in the browser. */
  public readonly savesBackup = input(true);
  public readonly run = input.required<ImportRun>();
  public readonly dateFormat = input('DD.MM.YYYY');

  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');

  protected readonly phase = signal<Phase>('confirm');
  private readonly current = signal<ImportStep | undefined>(undefined);
  private readonly progress = signal<ImportProgress | undefined>(undefined);
  private readonly outcome = signal<ImportOutcome | undefined>(undefined);

  protected readonly rows = computed(() =>
    SUMMARY_COLLECTIONS.map(({ collection, labelKey }) => ({
      labelKey,
      device: this.device().counts[collection],
      file: this.file().counts[collection],
    })),
  );
  protected readonly dates = computed(() => ({
    device: this.formatDate(this.device().newest),
    file: this.formatDate(this.file().newest),
  }));
  protected readonly warning = computed(() =>
    olderFileWarning(this.file(), this.device()),
  );
  protected readonly backupHintKey = computed(() =>
    backupHintKey(this.device(), this.savesBackup()),
  );

  private readonly stepIds = computed(() =>
    importSteps(this.fromFolder(), this.savesBackup()),
  );
  protected readonly steps = computed(() => {
    const failed = this.phase() === 'failed';
    const states = stepStates(
      this.stepIds(),
      this.phase() === 'done' ? undefined : this.current(),
      failed,
    );
    const progress = this.progress();
    return this.stepIds().map((id, index) => ({
      key: STEP_KEYS[id],
      state: states[index],
      stateKey: STATE_KEYS[states[index]],
      count:
        states[index] === 'running' &&
        progress !== undefined &&
        progress.total > 0
          ? { done: progress.done, total: progress.total }
          : undefined,
    }));
  });

  protected readonly titleKey = computed(() => {
    switch (this.phase()) {
      case 'confirm':
        return 'DATA_BACKUP.REPLACE_TITLE';
      case 'running':
        return 'DATA_BACKUP.RUNNING_TITLE';
      case 'done':
        return 'DATA_BACKUP.DONE_TITLE';
      case 'failed': {
        const outcome = this.outcome();
        return outcome?.kind === 'failed' && nothingChanged(outcome.messageKey)
          ? 'DATA_BACKUP.NOTHING_CHANGED_TITLE'
          : 'DATA_BACKUP.FAILED_TITLE';
      }
    }
  });

  /** The success message, or the message of the failure, with its values. */
  protected readonly result = computed(() => {
    const outcome = this.outcome();
    if (outcome === undefined) {
      return undefined;
    }
    if (outcome.kind === 'failed') {
      return {
        key: outcome.messageKey,
        skipped: 0,
        details:
          outcome.cause === undefined
            ? undefined
            : describeError(outcome.cause),
      };
    }
    return {
      key: outcome.finished
        ? 'IMPORT_SUCCESSFULLY'
        : 'IMPORT_STORED_NOT_FINISHED',
      skipped: outcome.skipped,
      details: undefined,
    };
  });

  public constructor() {
    addIcons({ closeOutline, refreshOutline });
    inject(DestroyRef).onDestroy(() => this.timers.forEach(clearTimeout));
  }

  protected async replace(): Promise<void> {
    if (this.phase() !== 'confirm') {
      return;
    }
    setSheetDismissible(this.host.nativeElement.closest('ion-modal'), false);
    this.phase.set('running');
    // The pressed button is gone with the confirmation.
    this.focusTitle();
    let last: number | undefined;
    const outcome = await this.run()((progress) => {
      const step = stepOfPhase(progress.phase);
      if (step !== this.current()) {
        this.announceStep(this.current(), step);
        this.current.set(step);
        last = undefined;
      }
      const now = Date.now();
      if (progressDue(now, last, progress.done, progress.total)) {
        last = now;
        this.progress.set(progress);
      }
    }).catch(
      // The import never rejects; should it still, the sheet must not stay
      // locked. It does not claim that nothing changed.
      (cause: unknown): ImportOutcome => ({
        kind: 'failed',
        messageKey: 'IMPORT_UNSUCCESSFULLY',
        cause,
      }),
    );
    this.outcome.set(outcome);
    this.phase.set(outcome.kind === 'imported' ? 'done' : 'failed');
    setSheetDismissible(this.host.nativeElement.closest('ion-modal'), true);
    this.focusTitle();
    if (outcome.kind === 'failed') {
      this.later(() => this.announceFailure(outcome), FAILURE_AFTER_FOCUS_MS);
    }
  }

  protected close(restore = false): void {
    const result: ImportSheetResult = { outcome: this.outcome(), restore };
    void this.modalController.dismiss(result, undefined, IMPORT_SHEET_ID);
  }

  private announceStep(
    previous: ImportStep | undefined,
    next: ImportStep,
  ): void {
    const nextLabel: string = this.translate.instant(STEP_KEYS[next]);
    this.announcer.announce(
      previous === undefined
        ? this.translate.instant('DATA_BACKUP.IMPORT_STEP_STARTED_A11Y', {
            next: nextLabel,
          })
        : this.translate.instant('DATA_BACKUP.IMPORT_STEP_DONE_NEXT_A11Y', {
            done: this.translate.instant(STEP_KEYS[previous]),
            next: nextLabel,
          }),
    );
  }

  /** After the view shows the new title. */
  private focusTitle(): void {
    this.later(() => this.title().nativeElement.focus());
  }

  private later(run: () => void, ms = 0): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      run();
    }, ms);
    this.timers.add(timer);
  }

  /** Which step failed, and why. */
  private announceFailure(outcome: ImportOutcome & { kind: 'failed' }): void {
    const current = this.current();
    const reason: string = this.translate.instant(outcome.messageKey);
    this.announcer.announce(
      current === undefined
        ? reason
        : `${this.translate.instant('DATA_BACKUP.IMPORT_STEP_FAILED_A11Y', {
            step: this.translate.instant(STEP_KEYS[current]),
          })} ${reason}`,
    );
  }

  /**
   * Day and time apart, so that each fits a narrow column; today and
   * yesterday by name. The time stays: it tells which is newer on one day.
   */
  private formatDate(
    time: number | undefined,
  ): { date: string; dayKey?: string; time: string } | undefined {
    if (time === undefined) {
      return undefined;
    }
    const when = moment(time);
    const dayKey = DAY_KEYS[backupDay(time, Date.now())];
    return {
      date: when.format(this.dateFormat()),
      ...(dayKey === undefined ? {} : { dayKey }),
      time: when.format('HH:mm'),
    };
  }
}
