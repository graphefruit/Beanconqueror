import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmarkCircleOutline } from 'ionicons/icons';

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
import { sameId } from '../../../stores/settings/scale-role-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';

const DRIP = 'DEVICES.LIVE.DRIP_REACHED';
const START = 'DEVICES.LIVE.START_REACHED';

/**
 * The weight of its scale, while that is connected, with the first drip and timer start
 * thresholds as gaps in a bar. The weight is no live region, it is read on request;
 * only reaching a mark is announced, once, and shown below. It listens to the
 * scale only while its page is in front: a mark reached before that shows, but
 * is not announced any more.
 */
@Component({
  selector: 'app-live-weight',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonIcon],
  template: `
    @if (connected()) {
      <div
        class="top"
        [class.long]="shown().length > 6"
        [style.--digits]="shown().length"
      >
        <p class="weight">{{ shown() }}<small> g</small></p>
        <p class="reached">
          @if (reachedText(); as text) {
            <span class="now">
              <ion-icon name="checkmark-circle-outline" aria-hidden="true" />
              <span>{{ text }}</span>
            </span>
          }
          @for (mark of placedMarks(); track mark.key) {
            <span
              class="room"
              aria-hidden="true"
              [attr.data-text]="mark.key | translate: { weight: mark.shown }"
            ></span>
          }
        </p>
        <div class="keys">
          @if (canTare()) {
            <button
              type="button"
              class="bq-outline-pill bq-outline-pill-key"
              (click)="tare()"
            >
              {{ 'A11Y.TARE_SCALE' | translate }}
            </button>
          }
          <button
            type="button"
            class="bq-outline-pill bq-outline-pill-key"
            (click)="announce()"
          >
            {{ 'DEVICES.LIVE.ANNOUNCE_WEIGHT_BUTTON' | translate }}
          </button>
        </div>
      </div>
      <div class="bar" aria-hidden="true">
        <span class="fill" [style.width.%]="fill()"></span>
        @for (mark of placedMarks(); track mark.key) {
          <span class="mark" [style.inset-inline-start.%]="mark.at"></span>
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
  `,
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      padding: calc(var(--bq-space-1) * 4.5) var(--bq-section-pad);
    }

    /* What was reached stands beside the weight. Where that leaves no room it
       stands below the buttons. Only the width decides, not the weight, and its
       room is kept from the start, so nothing moves under the finger. */
    .top {
      display: grid;
      grid-template: 'weight reached' 'keys keys' / auto minmax(0, 1fr);
      align-items: center;
      column-gap: var(--bq-space-3);
    }

    @container (max-width: 20.05em) {
      .top {
        grid-template: 'weight' 'keys' 'reached' / minmax(0, 1fr);
      }

      .top > .reached {
        margin-block-start: var(--bq-space-2);
      }

      .reached > .room {
        display: block;
      }
    }

    /* As large as the weight of a scale, and no larger than its card at large text. */
    .weight {
      grid-area: weight;
      --size: min(4rem, 72px);
      margin: 0;
      font-family: var(--bq-font-family-digits);
      font-size: var(--size);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      line-height: var(--size);
      white-space: nowrap;
      color: var(--bq-text-primary);

      small {
        font-size: min(1.25rem, 30px);
        font-weight: 500;
        line-height: 1;
        color: var(--bq-text-secondary);
      }
    }

    /* A longer weight is drawn smaller on a phone, as wide as one of three digits. */
    @container (max-width: 25.1em) {
      .long .weight {
        font-size: calc(var(--size) * 5 / var(--digits));
      }
    }

    .reached {
      --sign: 1.25rem;
      --sign-gap: calc(var(--bq-space-1) * 1.5);
      display: grid;
      grid-area: reached;
      grid-template-columns: minmax(0, 1fr);
      margin: 0;
      font-size: var(--bq-type-group);
      font-weight: 600;
      line-height: 1.3;
      color: var(--bq-text-primary);

      > * {
        grid-area: 1 / 1;
      }
    }

    .now {
      display: flex;
      gap: var(--sign-gap);
    }

    /* Beside the weight it is never higher than that. */
    .room {
      display: none;
      visibility: hidden;
      min-height: var(--sign);
      padding-inline-start: calc(var(--sign) + var(--sign-gap));

      &::after {
        content: attr(data-text);
      }
    }

    ion-icon {
      flex: none;
      font-size: var(--sign);
      color: var(--bq-brass);
    }

    .keys {
      display: flex;
      grid-area: keys;
      flex-wrap: wrap;
      gap: var(--bq-space-2);
      margin-block-start: var(--bq-space-3);

      > button {
        flex: 1 1 auto;
      }
    }

    .bar {
      position: relative;
      height: calc(var(--bq-space-1) * 2.5);
      margin-block: var(--bq-space-4) calc(var(--bq-space-1) * 2.5);
      overflow: hidden;
      border-radius: var(--bq-radius-pill);
      background: var(--bq-track);
    }

    .fill {
      display: block;
      height: 100%;
      background: var(--bq-brass);
    }

    /* A gap in the bar, so the marks need no colour. */
    .mark {
      position: absolute;
      inset-block: 0;
      width: 3px;
      margin-inline-start: -1.5px;
      background: var(--bq-surface-card);
    }

    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: calc(var(--bq-space-1) / 2) var(--bq-space-4);
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: var(--bq-type-caption);
      line-height: 1.4;
      color: var(--bq-text-secondary);
    }

    .hint {
      margin: calc(var(--bq-space-1) / -2) 0;
      line-height: 1.45;
      color: var(--bq-text-secondary);
    }
  `,
})
export class LiveWeightComponent {
  /** Of the scale, '' while none is set up. */
  public readonly scaleId = input.required<string>();

  private readonly deviceState = inject(DeviceState);
  private readonly settings = inject(SettingsStore).settings;
  private readonly translate = inject(TranslateService);
  private readonly announcer = inject(Announcer);
  private readonly uiLog = inject(UILog);
  private readonly uiToast = inject(UIToast);

  /** Undefined while it is not connected, also while another one is. */
  private readonly scale = computed(() => {
    const scale = this.deviceState.scale();
    return scale && sameId(scale.device_id, this.scaleId()) ? scale : undefined;
  });
  protected readonly connected = computed(() => this.scale() !== undefined);
  /** Some scales only send their weight and take no command. */
  protected readonly canTare = computed(
    () => this.scale()?.supportsTaring === true,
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
      shown: this.format(mark.grams),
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
    addIcons({ checkmarkCircleOutline });
    combineLatest([pageInFront(), toObservable(this.scale)])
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
      await this.scale()?.tare();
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
