import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';

import {
  IonBackButton,
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonLabel,
  IonSegment,
  IonSegmentButton,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { shareOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import { stringify } from 'safe-stable-stringify';

import { HeaderComponent } from '../../../../components/header/header.component';
import { LogLevel } from '../../../../enums/logs/log-level';
import { LogEntry } from '../../../../interfaces/log/log-entry';
import { ShareService } from '../../../../services/shareService/share-service.service';
import { UILog } from '../../../../services/uiLog';

/** Entries shown at once; the full log goes out through "Share logs". */
export const LOG_PAGE_SIZE = 100;

export type LogFilter = 'all' | 'errors';

export interface LogLine {
  /** When and how severe, e.g. "01.01.2026 10:00:00:000 · Error". */
  readonly head: string;
  /** The message with its parameters. */
  readonly message: string;
  readonly error: boolean;
}

/** One entry as the page shows it; the level is text, not only a colour. */
export function logLine(log: LogEntry): LogLine {
  return {
    head: `${log.timestamp} · ${log.level}`,
    // safe-stable-stringify: parameters may refer to themselves.
    message:
      log.params.length > 0
        ? `${log.message} - ${stringify(log.params)}`
        : log.message,
    error: log.level === LogLevel.ERR,
  };
}

/**
 * The entries of the log, newest first, a page at a time: all 3000 at once
 * left VoiceOver on iOS without anything to read or tap. Opened from the log
 * page, which keeps the switches and sharing short.
 */
@Component({
  selector: 'app-log-view',
  templateUrl: './log-view.component.html',
  styleUrl: './log-view.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    IonButton,
    IonIcon,
    IonSegment,
    IonSegmentButton,
    IonLabel,
  ],
})
export class LogViewComponent implements OnInit {
  private readonly uiLog = inject(UILog);
  private readonly shareService = inject(ShareService);

  private readonly entries = signal<readonly LogEntry[]>([]);
  private readonly shown = signal(LOG_PAGE_SIZE);
  public readonly filter = signal<LogFilter>('all');

  private readonly matching = computed(() => {
    const entries = this.entries();
    return this.filter() === 'errors'
      ? entries.filter((entry) => entry.level === LogLevel.ERR)
      : entries;
  });

  public readonly lines = computed<LogLine[]>(() =>
    this.matching().slice(-this.shown()).reverse().map(logLine),
  );
  public readonly hasEarlier = computed(
    () => this.matching().length > this.shown(),
  );

  /** Earlier sessions could not be read; the page says so. */
  public readonly earlierFailed = signal(false);

  public constructor() {
    addIcons({ shareOutline });
  }

  public ngOnInit(): void {
    this.entries.set([...this.uiLog.getLogs()]);
    this.uiLog.loadEarlier().then(
      () => this.entries.set([...this.uiLog.getLogs()]),
      (error: unknown) => {
        // The entries of this session still help.
        this.uiLog.error('Logs - earlier log entries not read', error);
        this.earlierFailed.set(true);
      },
    );
  }

  public showEarlier(): void {
    this.shown.update((count) => count + LOG_PAGE_SIZE);
  }

  /** A filter starts again with the newest page. */
  public choose(filter: LogFilter): void {
    this.filter.set(filter);
    this.shown.set(LOG_PAGE_SIZE);
  }

  /** The share service says first what is in the log. */
  public async share(): Promise<void> {
    await this.shareService.shareLogs();
  }
}
