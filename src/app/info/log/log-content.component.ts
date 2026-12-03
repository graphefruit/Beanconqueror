import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonCard,
  IonCheckbox,
  IonItem,
  IonList,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';
import { stringify } from 'safe-stable-stringify';

import { LogLevel } from '../../../enums/logs/log-level';
import { LogEntry } from '../../../interfaces/log/log-entry';
import { UILog } from '../../../services/uiLog';
import { DEVICE_LOGS } from '../../../stores/settings/settings-rules';
import { SectionTitleComponent } from '../../settings/group/section-title.component';
import { SettingsDevices } from '../../settings/settings-devices';
import { SettingsEditor } from '../../settings/settings-editor';

/** Entries shown at once; the full log goes out through "Send logs". */
export const LOG_PAGE_SIZE = 100;

interface LogLine {
  text: string;
  color: string;
}

function formatLogEntry(log: LogEntry): string {
  let formattedMessage = `${log.timestamp} - ${log.level} - ${log.message}`;
  if (log.params.length > 0) {
    // Use safe-stable-stringify to prevent bad surprises with circular references
    formattedMessage += ` - ${stringify(log.params)}`;
  }
  return formattedMessage;
}

/**
 * The colour of a line: text tokens only, readable in light and dark mode.
 * The level is part of the text, so the colour is no more than a hint.
 */
function levelToColor(level: LogLevel): string {
  switch (level) {
    case LogLevel.ERR:
      return 'var(--bq-text-accent)';
    case LogLevel.WARN:
      return 'var(--bq-text-secondary)';
    default:
      return 'var(--bq-text-primary)';
  }
}

/**
 * The device log switches and the entries of the log: on the log page on a
 * phone, beside the hub on a wide tablet. Shows the newest entries first, a
 * page at a time. All 3000 entries at once left VoiceOver on iOS without
 * anything to read or tap on this page.
 */
@Component({
  selector: 'app-log-content',
  templateUrl: './log-content.component.html',
  styleUrl: './log-content.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SectionTitleComponent,
    FormsModule,
    TranslatePipe,
    IonList,
    IonItem,
    IonCheckbox,
    IonCard,
    IonButton,
  ],
})
export class LogContentComponent implements OnInit {
  private readonly uiLog = inject(UILog);
  private readonly editor = new SettingsEditor();
  // Turns the device log on and off with the switches.
  private readonly devices = new SettingsDevices(this.editor);
  protected readonly settings = this.editor.settings;
  /** The four log switches in one place; the device pages link here. */
  protected readonly deviceLogs = DEVICE_LOGS;

  private readonly entries = signal<LogEntry[]>([]);
  private readonly shown = signal(LOG_PAGE_SIZE);

  public readonly lines = computed<LogLine[]>(() =>
    this.entries()
      .slice(-this.shown())
      .reverse()
      .map((_log) => ({
        text: formatLogEntry(_log),
        color: levelToColor(_log.level),
      })),
  );
  public readonly hasEarlier = computed(
    () => this.entries().length > this.shown(),
  );

  /** Earlier sessions could not be read; the page says so. */
  public readonly earlierFailed = signal(false);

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
    this.shown.update((_count) => _count + LOG_PAGE_SIZE);
  }

  protected async switchLog(
    field: (typeof DEVICE_LOGS)[number]['field'],
    on: boolean,
  ): Promise<void> {
    await this.devices.changeLog({ [field]: on });
  }
}
