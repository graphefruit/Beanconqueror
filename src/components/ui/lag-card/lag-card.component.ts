import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

/** Grams of miss within which a shot hit its target (lag-rules.ts). */
const BAND_G = 0.5;
/** Height of the chart and pixels per gram of miss (concept bqLagCard). */
const CHART_PX = 48;
const PX_PER_G = 8;
const DOT_EDGE_PX = 4;

/** A shot in the chart: across in percent, down in pixels. */
export interface LagDot {
  readonly x: number;
  readonly y: number;
  readonly hit: boolean;
}

/**
 * The last ten misses as dots: evenly across, up for too much in the cup,
 * filled within ±0.5 g, a ring outside. The dots are placed in pixels, so
 * they stay round at any width.
 */
export function lagDots(misses: readonly number[]): LagDot[] {
  const last = misses.slice(-10);
  const middle = CHART_PX / 2;
  return last.map((miss, index) => ({
    x: 5 + (index * 90) / Math.max(1, last.length - 1),
    y: Math.max(
      DOT_EDGE_PX,
      Math.min(CHART_PX - DOT_EDGE_PX, middle - miss * PX_PER_G),
    ),
    hit: Math.abs(miss) <= BAND_G,
  }));
}

/**
 * The lag of a machine (V4 12.13): its value and state as the title, where
 * it comes from, how the last ten shots hit their target with the same as a
 * sentence, and what can be done. All texts come translated; a part without
 * text is left out.
 */
@Component({
  selector: 'app-lag-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'region', '[attr.aria-labelledby]': 'titleId()' },
  template: `
    @if (program()) {
      <h3 class="title" [id]="titleId()">{{ program() }}</h3>
      <p class="value">{{ title() }}</p>
    } @else {
      <h3 class="title" [id]="titleId()">{{ title() }}</h3>
    }
    @if (origin()) {
      <p class="quiet">{{ origin() }}</p>
    }
    @if (dots().length > 0) {
      <div class="chart" dir="ltr" aria-hidden="true">
        <span class="band"></span>
        <span class="middle"></span>
        @for (dot of dots(); track $index) {
          <span
            class="dot"
            [class.hit]="dot.hit"
            [style.left.%]="dot.x"
            [style.top.px]="dot.y"
          ></span>
        }
      </div>
      <p class="quiet">{{ alt() }}</p>
    }
    @if (hint()) {
      <p class="quiet">{{ hint() }}</p>
    }
    @if (changeLabel() || resetLabel()) {
      <div class="actions">
        @if (changeLabel()) {
          <button type="button" class="outline" (click)="changed.emit()">
            {{ changeLabel() }}
          </button>
        }
        @if (resetLabel()) {
          <button type="button" class="text" (click)="resetTapped.emit()">
            {{ resetLabel() }}
          </button>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--bq-stack);
      padding: var(--bq-card-pad);
      border: 1px solid var(--bq-card-edge);
      border-radius: var(--bq-radius-card);
      background: var(--bq-surface-card);
      box-shadow: var(--bq-shadow-card);
      color: var(--bq-text-primary);
    }

    p,
    h3 {
      margin: 0;
      overflow-wrap: break-word;
    }

    .title {
      font-size: var(--bq-type-lead);
      font-weight: 700;
      line-height: var(--bq-leading-caption);
    }

    .value {
      font-size: var(--bq-type-body);
      line-height: var(--bq-leading-caption);
    }

    .quiet {
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }

    .chart {
      position: relative;
      height: var(--bq-space-12);
    }

    .band {
      position: absolute;
      inset-inline: 0;
      top: calc(50% - var(--bq-space-1));
      height: var(--bq-space-2);
      background: var(--bq-surface-icon);
    }

    .middle {
      position: absolute;
      inset-inline: 0;
      top: 50%;
      border-top: 1px solid var(--bq-border-strong);
    }

    .dot {
      position: absolute;
      width: 7px;
      height: 7px;
      border: 1.5px solid currentColor;
      border-radius: var(--bq-radius-pill);
      transform: translate(-50%, -50%);
    }

    .dot.hit {
      background: currentColor;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--bq-space-2);
    }

    button {
      position: relative;
      min-height: var(--bq-touch-target);
      border: 0;
      background: transparent;
      font: inherit;
      font-size: var(--bq-type-body);
      line-height: var(--bq-leading-caption);
      cursor: pointer;
    }

    .text {
      padding: 0 var(--bq-space-2);
      color: var(--bq-text-accent);
      font-weight: 600;
    }

    .outline {
      min-height: calc(var(--bq-touch-target) - var(--bq-space-1));
      padding: var(--bq-space-1) var(--bq-space-4);
      border: 1px solid var(--bq-border-strong);
      border-radius: var(--bq-radius-pill);
      color: var(--bq-text-primary);
      font-weight: 500;
    }

    button:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: var(--bq-focus-ring-offset);
    }
  `,
})
export class LagCardComponent {
  /** Value and state, e.g. "Lag 0.90 s · settled". */
  public readonly title = input.required<string>();
  /** The program as the heading, with the title below it; none for a machine without programs. */
  public readonly program = input('');
  /** Where the value comes from, e.g. "learned from 12 shots". */
  public readonly origin = input('');
  /** How far the shots missed their target in grams, oldest first. */
  public readonly misses = input<readonly number[]>([]);
  /** The chart as a sentence, shown below it. */
  public readonly alt = input('');
  /** A hint, e.g. why the lag is unstable. */
  public readonly hint = input('');
  public readonly resetLabel = input('');
  public readonly changeLabel = input('');
  /** Unique within the page, for the name of the region. */
  public readonly cardId = input.required<string>();
  /** "Reset" was tapped. */
  public readonly resetTapped = output();
  /** "Change" was tapped. */
  public readonly changed = output();

  protected readonly titleId = computed(() => `${this.cardId()}-title`);
  protected readonly dots = computed(() => lagDots(this.misses()));
}
