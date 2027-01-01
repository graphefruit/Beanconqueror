import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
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

import { IonIcon } from '@ionic/angular';

import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';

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
 *
 * With `inCard` it heads the card of its section, see `app-section-card`.
 */
@Component({
  selector: 'app-section-title',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, NgTemplateOutlet],
  template: `
    <ng-template #text>
      @if (icon()) {
        <ion-icon [name]="icon()" aria-hidden="true" />
      }
      <span><ng-content /></span>
    </ng-template>
    @switch (shownLevel()) {
      @case (2) {
        <h2
          [class]="look()"
          [attr.id]="headingId() || null"
          [attr.tabindex]="headingId() ? -1 : null"
        >
          <ng-container [ngTemplateOutlet]="text" />
        </h2>
      }
      @case (3) {
        <h3
          [class]="look()"
          [attr.id]="headingId() || null"
          [attr.tabindex]="headingId() ? -1 : null"
        >
          <ng-container [ngTemplateOutlet]="text" />
        </h3>
      }
      @case (4) {
        <h4
          [class]="look()"
          [attr.id]="headingId() || null"
          [attr.tabindex]="headingId() ? -1 : null"
        >
          <ng-container [ngTemplateOutlet]="text" />
        </h4>
      }
      @default {
        <h5
          [class]="look()"
          [attr.id]="headingId() || null"
          [attr.tabindex]="headingId() ? -1 : null"
        >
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
  /** The sign before the words, the name of a registered icon; none without. */
  public readonly icon = input('');
  public readonly inCard = input(false, { transform: booleanAttribute });
  /** With an id the heading can take the focus, e.g. once its last row is gone. */
  public readonly headingId = input('');

  protected readonly shownLevel = shownLevel(this.level);
  protected readonly look = computed(() =>
    this.inCard() ? 'bq-section-head' : 'bq-section-title',
  );
}

/**
 * The headers of an accordion group as headings of `level`, following
 * HEADING_OFFSET like app-section-title. Ionic puts the heading role on a
 * wrapper inside the accordion's shadow root, out of reach of
 * SubordinateHeadingsDirective, so the level is given here. At large text their rows lie
 * as those of an `app-section-card`.
 */
@Directive({
  selector: 'ion-accordion-group[appSectionHeadings]',
  host: { '[class.bq-large]': 'large()' },
})
export class SectionHeadingsDirective {
  /** The level on a page of its own. */
  public readonly level = input<2 | 3>(2);
  protected readonly large = largeTextOfApp();

  public constructor() {
    const group =
      inject<ElementRef<{ headingLevel?: number }>>(ElementRef).nativeElement;
    const level = shownLevel(this.level);
    // A property of Ionic's element, not of a known DOM element, so no host binding.
    effect(() => (group.headingLevel = level()));
  }
}
