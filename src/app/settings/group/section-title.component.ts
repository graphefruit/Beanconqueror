import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  InjectionToken,
  input,
} from '@angular/core';

/**
 * How many levels the headings of a settings page go down where it is shown
 * below another title, e.g. beside the hub on a wide tablet (1), instead of on
 * a page of its own (0).
 */
export const HEADING_OFFSET = new InjectionToken<number>('HEADING_OFFSET');

/**
 * The title of a section of a settings page: h2 on a page of its own, one
 * level lower where the page is shown below another title (HEADING_OFFSET).
 * A real heading element, since some browsers and tools take the level of
 * h1 to h6 from the tag and not from aria-level.
 */
@Component({
  selector: 'app-section-title',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet],
  template: `
    <ng-template #text><ng-content /></ng-template>
    @switch (shownLevel()) {
      @case (2) {
        <h2 class="bq-section-title">
          <ng-container [ngTemplateOutlet]="text" />
        </h2>
      }
      @case (3) {
        <h3 class="bq-section-title">
          <ng-container [ngTemplateOutlet]="text" />
        </h3>
      }
      @default {
        <h4 class="bq-section-title">
          <ng-container [ngTemplateOutlet]="text" />
        </h4>
      }
    }
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class SectionTitleComponent {
  /** The level on a page of its own. */
  public readonly level = input<2 | 3>(2);
  private readonly offset = inject(HEADING_OFFSET, { optional: true }) ?? 0;
  protected readonly shownLevel = computed(() => this.level() + this.offset);
}
