import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';

import { IonButton } from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { combineLatest, EMPTY, map, startWith, switchMap } from 'rxjs';

import { spokenValueText } from '../../../directive/range-name.directive';
import { Announcer } from '../../../services/a11y/announcer.service';
import { pageInFront } from '../../../services/a11y/page-in-front';
import { UILog } from '../../../services/uiLog';
import { UIToast } from '../../../services/uiToast';
import { numberText } from '../../../stores/core/number-text';
import { DeviceState } from '../../../stores/devices/device-state';
import {
  marksReached,
  WeightMark,
} from '../../../stores/settings/device-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';

const DRIP = 'DEVICES.LIVE.DRIP_REACHED';
const START = 'DEVICES.LIVE.START_REACHED';

/**
 * The weight of the connected scale with the first drip and timer start
 * thresholds as marks. The weight is no live region, it is read on request;
 * only reaching a mark is announced, once, and shown below. It listens to the
 * scale only while its page is in front: a mark reached before that shows, but
 * is not announced any more.
 */
@Component({
  selector: 'app-live-weight',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonButton],
  template: `
    @if (connected()) {
      <div class="weight-row">
        <p class="weight">
          {{ 'DEVICES.LIVE.WEIGHT' | translate: { weight: shown() } }}
        </p>
        @if (canTare()) {
          <ion-button fill="outline" size="small" (click)="tare()">
            {{ 'A11Y.TARE_SCALE' | translate }}
          </ion-button>
        }
        <ion-button fill="clear" size="small" (click)="announce()">
          {{ 'DEVICES.LIVE.ANNOUNCE_WEIGHT_BUTTON' | translate }}
        </ion-button>
      </div>
      <div class="bar" aria-hidden="true">
        <span class="fill" [style.width.%]="fill()"></span>
        @for (mark of placedMarks(); track mark.key) {
          <span
            class="mark"
            [class.start]="mark.key === start"
            [style.inset-inline-start.%]="mark.at"
          ></span>
        }
      </div>
      <ul class="legend">
        <li>
          {{ 'DEVICES.LIVE.DRIP_MARK' | translate: { weight: dripShown() } }}
        </li>
        @if (startShown(); as startWeight) {
          <li>
            {{ 'DEVICES.LIVE.START_MARK' | translate: { weight: startWeight } }}
          </li>
        } @else {
          <li>{{ 'DEVICES.LIVE.START_OFF' | translate }}</li>
        }
      </ul>
    } @else {
      <p class="hint">{{ 'DEVICES.LIVE.NOT_CONNECTED' | translate }}</p>
    }
    <p class="reached">{{ reachedText() }}</p>
  `,
  styles: `
    :host {
      display: block;
      padding: var(--bq-space-3) var(--bq-section-pad) var(--bq-section-after);
    }
    .weight-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--bq-space-2);
    }
    .weight {
      flex: 1 1 auto;
      margin: 0;
      font-family: var(--bq-font-family-digits);
      font-size: var(--bq-type-headline);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--bq-text-primary);
    }
    .bar {
      position: relative;
      height: 8px;
      margin: var(--bq-space-3) 0;
      border-radius: var(--bq-radius-pill);
      background: var(--bq-surface-mid);
    }
    .fill {
      display: block;
      height: 100%;
      border-radius: inherit;
      background: var(--bq-text-secondary);
    }
    .mark {
      position: absolute;
      top: -4px;
      width: 2px;
      height: 16px;
      background: var(--bq-text-primary);
    }
    .mark.start {
      width: 4px;
      background: var(--bq-text-accent);
    }
    .legend,
    .hint,
    .reached {
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }
    .reached:empty {
      display: none;
    }
  `,
})
export class LiveWeightComponent {
  private readonly deviceState = inject(DeviceState);
  private readonly settings = inject(SettingsStore).settings;
  private readonly translate = inject(TranslateService);
  private readonly announcer = inject(Announcer);
  private readonly uiLog = inject(UILog);
  private readonly uiToast = inject(UIToast);

  protected readonly start = START;
  protected readonly connected = this.deviceState.scaleConnected;
  /** Some scales only send their weight and take no command. */
  protected readonly canTare = computed(
    () => this.deviceState.scale()?.supportsTaring === true,
  );

  private readonly weight = signal(0);
  protected readonly reachedText = signal('');
  private reached: ReadonlySet<string> = new Set();

  private readonly marks = computed((): WeightMark[] => {
    const settings = this.settings();
    const marks = [
      { key: DRIP, grams: settings.bluetooth_scale_first_drip_threshold },
    ];
    if (settings.bluetooth_scale_listening_threshold_active) {
      marks.push({
        key: START,
        grams: settings.bluetooth_scale_listening_threshold_start,
      });
    }
    return marks;
  });

  /** The bar ends well above the highest mark, at 3 g at least. */
  private readonly barMax = computed(() =>
    Math.max(3, ...this.marks().map((mark) => mark.grams * 1.5)),
  );

  protected readonly fill = computed(() =>
    Math.max(0, Math.min(100, (this.weight() / this.barMax()) * 100)),
  );
  protected readonly placedMarks = computed(() =>
    this.marks().map((mark) => ({
      key: mark.key,
      at: Math.min(100, (mark.grams / this.barMax()) * 100),
    })),
  );
  protected readonly shown = computed(() => this.format(this.weight()));
  protected readonly dripShown = computed(() =>
    this.format(this.settings().bluetooth_scale_first_drip_threshold),
  );
  protected readonly startShown = computed(() => {
    const settings = this.settings();
    return settings.bluetooth_scale_listening_threshold_active
      ? this.format(settings.bluetooth_scale_listening_threshold_start)
      : '';
  });

  public constructor() {
    combineLatest([pageInFront(), toObservable(this.deviceState.scale)])
      .pipe(
        switchMap(([inFront, scale]) =>
          inFront && scale
            ? scale.weightChange.pipe(
                map((event) => event.actual),
                startWith(scale.getWeight()),
                // The first is what lay on the scale already.
                map((weight, index) => ({ weight, news: index > 0 })),
              )
            : EMPTY,
        ),
        takeUntilDestroyed(),
      )
      .subscribe(({ weight, news }) => this.show(weight, news));
  }

  private show(weight: number, news: boolean): void {
    this.weight.set(weight);
    const { reached, crossed } = marksReached(
      weight,
      this.marks(),
      this.reached,
    );
    this.reached = reached;
    const last = crossed.at(-1);
    if (last) {
      this.reachedText.set(
        this.translate.instant(last.key, {
          weight: this.format(last.grams),
        }) as string,
      );
      if (news) {
        this.announcer.announce(
          this.translate.instant(last.key, {
            weight: spokenGrams(last.grams),
          }) as string,
        );
      }
    } else if (reached.size === 0) {
      this.reachedText.set('');
    }
  }

  public async tare(): Promise<void> {
    try {
      await this.deviceState.scale()?.tare();
    } catch (error: unknown) {
      this.uiLog.error('Taring the scale failed', error);
      await this.uiToast.showErrorToast('DEVICES.LIVE.TARE_FAILED');
    }
  }

  public announce(): void {
    this.announcer.announce(
      this.translate.instant('DEVICES.LIVE.WEIGHT_SPOKEN', {
        weight: spokenGrams(this.weight()),
      }) as string,
    );
  }

  private format(grams: number): string {
    const language = this.translate.getCurrentLang() ?? 'en';
    return numberText(grams, language, { min: 1, max: 1 });
  }
}

/** Grams as a screen reader says them, in the language of the device. */
function spokenGrams(grams: number): string {
  return spokenValueText(grams, 0.1, '');
}
