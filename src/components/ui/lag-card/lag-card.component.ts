import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

/** Grams of miss within which a shot hit its target (lag-rules.ts). */
const BAND_G = 0.5;
/** Height of the chart and pixels per gram of miss. */
const CHART_PX = 56;
const PX_PER_G = 14;
const DOT_EDGE_PX = 5;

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
 * The lag of a machine: its value and state as the title, where
 * it comes from, how the last ten shots hit their target with the same as a
 * sentence, and what can be done. A `heading` names what value and state are of,
 * where the title does not. All texts come translated; a part without
 * text is left out.
 */
@Component({
  selector: 'app-lag-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'region',
    '[attr.aria-labelledby]': 'labelledBy()',
    '[class.plain]': 'plain()',
  },
  template: `
    @if (heading()) {
      <h3 class="title heading" [id]="titleId() + '-heading'">
        {{ heading() }}
      </h3>
      <p class="title" [id]="titleId()">{{ title() }}</p>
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
    @if (resetLabel()) {
      <div class="actions">
        <button
          type="button"
          [class]="plain() ? 'bq-outline-pill bq-outline-pill-key' : 'text'"
          (click)="resetTapped.emit()"
        >
          {{ resetLabel() }}
        </button>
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

    /* Within a sheet, which is the card. */
    :host(.plain) {
      border: 0;
      border-radius: 0;
      background: none;
      box-shadow: none;

      .title {
        font-size: 1.0625rem;
      }

      .heading + .title {
        font-weight: 650;
      }

      .chart {
        margin-block: var(--bq-space-2);
      }

      button {
        width: 100%;
        margin-block-start: var(--bq-space-3);
      }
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

    .quiet {
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }

    .chart {
      position: relative;
      height: calc(var(--bq-space-1) * 14);
    }

    .band {
      position: absolute;
      inset-inline: 0;
      top: calc(50% - var(--bq-space-1) * 1.25);
      height: calc(var(--bq-space-1) * 2.5);
      border-radius: var(--bq-radius-pill);
      background: var(--bq-track);
    }

    .middle {
      position: absolute;
      inset-inline: 0;
      top: 50%;
      border-top: 1px solid var(--bq-border-strong);
    }

    .dot {
      position: absolute;
      box-sizing: border-box;
      width: 9px;
      height: 9px;
      border: 1.5px solid var(--bq-brass);
      border-radius: var(--bq-radius-pill);
      transform: translate(-50%, -50%);
    }

    .dot.hit {
      background: var(--bq-brass);
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--bq-space-2);
    }

    .text {
      position: relative;
      min-height: var(--bq-touch-target);
      border: 0;
      background: transparent;
      font: inherit;
      font-size: var(--bq-type-body);
      line-height: var(--bq-leading-caption);
      cursor: pointer;
    }

    /* Its text in line with the text above; the padding keeps the target. */
    .text {
      margin-inline-start: calc(-1 * var(--bq-space-2));
      padding: 0 var(--bq-space-2);
      color: var(--bq-text-accent);
      font-weight: 600;
      text-align: start;
    }

    button:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: var(--bq-focus-ring-offset);
    }
  `,
})
export class LagCardComponent {
  /** What the title is the value of, e.g. "Lag, learned". */
  public readonly heading = input('');
  /** Value and state, e.g. "Lag 0.90 s · settled", or without "Lag" below a heading. */
  public readonly title = input.required<string>();
  /** Where the value comes from, e.g. "learned from 12 shots". */
  public readonly origin = input('');
  /** How far the shots missed their target in grams, oldest first. */
  public readonly misses = input<readonly number[]>([]);
  /** The chart as a sentence, shown below it. */
  public readonly alt = input('');
  /** A hint, e.g. why the lag is unstable. */
  public readonly hint = input('');
  public readonly resetLabel = input('');
  /** A part of a sheet, not a card. */
  public readonly plain = input(false, { transform: booleanAttribute });
  /** Unique within the page, for the name of the region. */
  public readonly cardId = input.required<string>();
  /** "Reset" was tapped. */
  public readonly resetTapped = output();

  protected readonly titleId = computed(() => `${this.cardId()}-title`);
  protected readonly labelledBy = computed(() =>
    this.heading()
      ? `${this.titleId()}-heading ${this.titleId()}`
      : this.titleId(),
  );
  protected readonly dots = computed(() => lagDots(this.misses()));
}
