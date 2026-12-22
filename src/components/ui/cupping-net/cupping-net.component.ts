import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

/** A point of the net: x and y in its square of 100. */
interface NetPoint {
  readonly x: number;
  readonly y: number;
}

const CENTRE = 50;
const RADIUS = 40;

function at(index: number, count: number, share: number): NetPoint {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
  return {
    x: +(CENTRE + Math.cos(angle) * RADIUS * share).toFixed(2),
    y: +(CENTRE + Math.sin(angle) * RADIUS * share).toFixed(2),
  };
}

function points(list: readonly NetPoint[]): string {
  return list.map((point) => `${point.x},${point.y}`).join(' ');
}

/**
 * The cupping as a net of its ten features (the radar of the app), drawn
 * from 0 to 10. Each set feature is a dot on its axis from the first one
 * on, so the net answers every entry; the area stands only when all are
 * set, as a feature not set must never look like 0. A picture only: the
 * values stand as text next to it.
 */
@Component({
  selector: 'app-cupping-net',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: block;
    }

    svg {
      display: block;
      width: 100%;
      height: auto;
      overflow: visible;
    }

    .grid {
      fill: none;
      stroke: var(--bq-border-strong);
      stroke-width: 0.4;
    }

    .area {
      fill: color-mix(in srgb, var(--bq-action-primary) 28%, transparent);
      stroke: var(--bq-action-primary);
      stroke-width: 0.8;
    }

    .dot {
      fill: var(--bq-action-primary);
    }

    text {
      fill: var(--bq-text-secondary);
      font-size: 6.4px;
    }
  `,
  template: `
    <svg
      [attr.viewBox]="labels().length ? '-30 -6 160 112' : '6 6 88 88'"
      aria-hidden="true"
      focusable="false"
    >
      @for (ring of rings; track ring) {
        <polygon class="grid" [attr.points]="ring" />
      }
      @for (spoke of spokes(); track $index) {
        <line
          class="grid"
          x1="50"
          y1="50"
          [attr.x2]="spoke.x"
          [attr.y2]="spoke.y"
        />
      }
      @if (area(); as shape) {
        <polygon class="area" [attr.points]="shape" />
      }
      @for (dot of marks(); track $index) {
        <circle
          class="dot"
          [attr.r]="dotRadius()"
          [attr.cx]="dot.x"
          [attr.cy]="dot.y"
        />
      }
      @for (label of placedLabels(); track $index) {
        <text
          [attr.x]="label.x"
          [attr.y]="label.y"
          [attr.text-anchor]="label.anchor"
        >
          {{ label.text }}
        </text>
      }
    </svg>
  `,
})
export class CuppingNetComponent {
  /** The ten features, from 0 to 10; null for a feature not set. */
  public readonly values = input.required<readonly (number | null)[]>();
  /** Names of the axes, for the large net; none for the small one. */
  public readonly labels = input<readonly string[]>([]);

  private readonly count = computed(() => this.values().length);
  protected readonly rings = [0.2, 0.4, 0.6, 0.8, 1].map((share) =>
    points(Array.from({ length: 10 }, (_, index) => at(index, 10, share))),
  );
  protected readonly spokes = computed(() =>
    this.values().map((_, index) => at(index, this.count(), 1)),
  );
  private readonly placed = computed(() =>
    this.values().map((value, index) =>
      at(index, this.count(), Math.min(10, Math.max(0, value ?? 0)) / 10),
    ),
  );
  protected readonly area = computed(() =>
    this.values().every((value) => value !== null)
      ? points(this.placed())
      : undefined,
  );
  protected readonly marks = computed(() =>
    this.placed().filter((_, index) => this.values()[index] !== null),
  );
  // The small net is drawn at about 80 px: a larger dot keeps an entry seen.
  protected readonly dotRadius = computed(() =>
    this.labels().length ? 1.6 : 2.4,
  );
  protected readonly placedLabels = computed(() =>
    this.labels().map((text, index) => {
      const point = at(index, this.count(), 1.12);
      const side = point.x - CENTRE;
      return {
        text,
        x: point.x,
        y: +(point.y + 1.5).toFixed(2),
        anchor: Math.abs(side) < 2 ? 'middle' : side > 0 ? 'start' : 'end',
      };
    }),
  );
}
