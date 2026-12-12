import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { SanremoProfile } from '../../stores/sanremo/profile-codec';
import { curveOf } from '../../stores/sanremo/profile-text-rules';
import { srText } from './sr-text';

const WIDTH = 300;
const HEIGHT = 100;

/**
 * The preview of a profile as the machine's own simulator computes it:
 * pressure dashed on 0–9 bar, flow solid on 0–8 ml/s. One image with a text
 * alternative; the legend is for the eye only.
 */
@Component({
  selector: 'app-sr-profile-curve',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <svg
      role="img"
      [attr.aria-label]="said()"
      [attr.viewBox]="viewBox"
      preserveAspectRatio="none"
    >
      <line class="grid" x1="0" y1="0.5" [attr.x2]="width" y2="0.5" />
      <line
        class="grid"
        x1="0"
        [attr.y1]="half"
        [attr.x2]="width"
        [attr.y2]="half"
      />
      <line
        class="grid"
        x1="0"
        [attr.y1]="bottom"
        [attr.x2]="width"
        [attr.y2]="bottom"
      />
      <path class="flow" [attr.d]="curve().flow" />
      <path class="pressure" [attr.d]="curve().pressure" />
    </svg>
    <p class="legend" aria-hidden="true">
      <span
        ><i class="pressure"></i
        >{{ 'SANREMO_PROFILE_LEGEND_PRESSURE' | translate }}</span
      >
      <span><i class="flow"></i>{{ legendFlow() }}</span>
    </p>
  `,
  styles: `
    :host {
      display: block;
      margin: var(--bq-space-3) var(--bq-gutter) 0;
      padding: var(--bq-card-pad);
      border: 1px solid var(--bq-card-edge);
      border-radius: var(--bq-radius-card);
      background: var(--bq-surface-card);
      box-shadow: var(--bq-shadow-card);
    }

    svg {
      display: block;
      width: 100%;
      height: 120px;
      overflow: visible;
    }

    path,
    line {
      fill: none;
      vector-effect: non-scaling-stroke;
    }

    .grid {
      stroke: var(--bq-border-subtle);
      stroke-width: 1;
    }

    path {
      stroke-width: 2.5;
      stroke-linejoin: round;
    }

    path.pressure {
      stroke: var(--bq-graph-pressure);
      stroke-dasharray: 6 3;
    }

    path.flow {
      stroke: var(--bq-graph-flow);
    }

    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: var(--bq-space-1) var(--bq-space-3);
      margin: var(--bq-space-2) 0 0;
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }

    .legend span {
      display: inline-flex;
      align-items: center;
      gap: var(--bq-space-1);
    }

    i {
      display: inline-block;
      width: var(--bq-space-6);
      border-top: 3px solid var(--bq-graph-flow);
    }

    i.pressure {
      border-top: 3px dashed var(--bq-graph-pressure);
    }
  `,
})
export class SrProfileCurveComponent {
  private readonly translate = inject(TranslateService);

  public readonly profile = input.required<SanremoProfile>();
  /** The language of the app, for the numbers. */
  public readonly language = input.required<string>();

  protected readonly width = WIDTH;
  protected readonly half = HEIGHT / 2;
  protected readonly bottom = HEIGHT - 0.5;
  protected readonly viewBox = `0 0 ${WIDTH} ${HEIGHT}`;

  protected readonly curve = computed(() =>
    curveOf(this.profile(), WIDTH, HEIGHT, this.language()),
  );
  protected readonly said = computed(() =>
    srText(this.translate, this.curve().said),
  );
  protected readonly legendFlow = computed(() =>
    srText(this.translate, this.curve().legendFlow),
  );
}
