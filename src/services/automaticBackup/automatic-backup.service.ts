import { inject, Service } from '@angular/core';

import { App } from '@capacitor/app';

import { AppEventType } from '../../enums/appEvent/appEvent';
import { EventQueueService } from '../queueService/queue-service.service';
import { UILog } from '../uiLog';

const DELAY_AFTER_LAST_CHANGE_MS = 3000;
const MAX_DEFER_AFTER_CHANGE_MS = 30_000;
const RUN_TIME_LIMIT_MS = 5 * 60 * 1000;
const USER_ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'input'] as const;

/**
 * Writes the automatic backups a few seconds after the stored data last
 * changed and the user is idle. Only one run writes at a time: changes that
 * come while it writes lead to exactly one more run after it. A run that is
 * not done after five minutes no longer holds the next one back: a write that
 * never ends, as after the database connection was lost, would otherwise stop
 * the automatic backups until the app is started again.
 */
@Service()
export class AutomaticBackupService {
  private readonly eventQueue = inject(EventQueueService);
  private readonly uiLog = inject(UILog);

  private timer: ReturnType<typeof setTimeout> | undefined;
  private deadline = 0;
  private running = false;
  private runAgain = false;

  /**
   * `_save` resolves or rejects once nothing is written anymore.
   */
  public start(_platformName: string, _save: () => Promise<unknown>): void {
    const saveNow = () => {
      clearTimeout(this.timer);
      this.timer = undefined;
      this.deadline = 0;
      void this.run(_platformName, _save);
    };
    const schedule = (delayMs: number) => {
      clearTimeout(this.timer);
      this.timer = setTimeout(saveNow, delayMs);
    };
    this.eventQueue.on(AppEventType.STORAGE_CHANGED).subscribe(() => {
      if (this.deadline === 0) {
        this.deadline = Date.now() + MAX_DEFER_AFTER_CHANGE_MS;
      }
      schedule(DELAY_AFTER_LAST_CHANGE_MS);
    });
    const deferWhileActive = () => {
      if (this.timer === undefined) {
        return;
      }
      const remaining = this.deadline - Date.now();
      if (remaining <= 0) {
        return;
      }
      schedule(Math.min(DELAY_AFTER_LAST_CHANGE_MS, remaining));
    };
    for (const eventName of USER_ACTIVITY_EVENTS) {
      document.addEventListener(eventName, deferWhileActive, {
        capture: true,
        passive: true,
      });
    }
    // The timer may never fire once the app is in the background.
    const saveIfWaiting = () => {
      if (this.timer !== undefined) {
        saveNow();
      }
    };
    void App.addListener('pause', saveIfWaiting);
    // iOS only tells of the pause once the app is in the background, which
    // it never is when it is closed from the app switcher; it is inactive
    // as soon as the switcher opens.
    void App.addListener('appStateChange', (_state) => {
      if (!_state.isActive) {
        saveIfWaiting();
      }
    });
  }

  private async run(
    _platformName: string,
    _save: () => Promise<unknown>,
  ): Promise<void> {
    if (this.running) {
      this.runAgain = true;
      return;
    }
    this.running = true;
    try {
      do {
        this.runAgain = false;
        this.uiLog.log(_platformName + ' - Start to export ZIP file');
        let timeLimit: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([
            _save(),
            new Promise((_resolve, _reject) => {
              timeLimit = setTimeout(
                () => _reject(new Error('Not done within the time limit')),
                RUN_TIME_LIMIT_MS,
              );
            }),
          ]);
        } catch (ex) {
          this.uiLog.error('Automatic backup failed', ex);
        } finally {
          clearTimeout(timeLimit);
        }
      } while (this.runAgain);
    } finally {
      this.running = false;
    }
  }
}
