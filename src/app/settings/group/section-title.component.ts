import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  effect,
  ElementRef,
  inject,
  InjectionToken,
  input,
  Signal,
} from '@angular/core';

/**
 * How many levels the headings of a settings page go down where it is shown
 * below another title, e.g. beside the hub on a wide tablet (1), instead of on
 * a page of its own (0).
 */
export const HEADING_OFFSET = new InjectionToken<number>('HEADING_OFFSET');

/** The level a heading of `level` on a page of its own is shown at here. */
export function shownLevel(level: Signal<number>): Signal<number> {
  const offset = inject(HEADING_OFFSET, { optional: true }) ?? 0;
  return computed(() => level() + offset);
}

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
      @case (4) {
        <h4 class="bq-section-title">
          <ng-container [ngTemplateOutlet]="text" />
        </h4>
      }
      @default {
        <h5 class="bq-section-title">
          <ng-container [ngTemplateOutlet]="text" />
        </h5>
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
  public readonly level = input<2 | 3 | 4>(2);
  protected readonly shownLevel = shownLevel(this.level);
}

/**
 * The headers of an accordion group as headings of `level`, following
 * HEADING_OFFSET like app-section-title. Ionic puts the heading role on a
 * wrapper inside the accordion's shadow root, out of reach of
 * SubordinateHeadingsDirective, so the level is given here.
 */
@Directive({ selector: 'ion-accordion-group[appSectionHeadings]' })
export class SectionHeadingsDirective {
  /** The level on a page of its own. */
  public readonly level = input<2 | 3>(2);

  public constructor() {
    const group =
      inject<ElementRef<{ headingLevel?: number }>>(ElementRef).nativeElement;
    const level = shownLevel(this.level);
    // A property of Ionic's element, not of a known DOM element, so no host binding.
    effect(() => (group.headingLevel = level()));
  }
}
