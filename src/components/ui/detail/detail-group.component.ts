import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';

import { shownLevel } from '../../../app/settings/group/section-title.component';
import { largeTextOfApp } from '../cell-grid/large-text';

let nextId = 0;

/**
 * A group of the values of a detail as a card of its own (`.bq-section-card`) under its
 * heading, "Rezept" or "Mahlen", with a sign before the words if given: a region named by
 * the heading, so a screen reader can jump from group to group. What it holds as `rows`
 * goes from edge to edge below a line and brings its own padding; without the line (`lined`)
 * where a strip of chips or a folded part comes first. A key for the whole group (`[bqAction]`,
 * "Manage") stands at the end of its heading. Its heading goes a level down where the page
 * stands below another title.
 */
@Component({
  selector: 'app-detail-group',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, NgTemplateOutlet],
  host: {
    '[class.bq-large]': 'large()',
    '[class.rows]': 'rows()',
    '[class.lined]': 'rows() && lined()',
  },
  styles: `
    /* The values it holds stand 14 below each other, a text 16/600, a number 19/600 and
       its unit 13/500, so none reads as its label. */
    :host {
      --bq-values-gap: calc(var(--bq-space-3) + var(--bq-space-1) / 2);
      --bq-values-weight: 600;
      --bq-values-figure: 1.1875rem;
      --bq-values-unit: var(--bq-type-label);
      --bq-values-unit-weight: 500;

      display: block;
    }

    /* Where both do not fit beside each other the key goes below the heading. */
    .top {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      justify-content: flex-end;
    }

    .bq-section-head {
      flex: 1 1 auto;
    }

    :host(.rows) {
      section {
        overflow: hidden;
      }
    }

    :host(.lined) {
      :is(h2, h3, h4) {
        padding-block-end: var(--bq-space-3);
        border-block-end: 1px solid var(--bq-card-line);
      }
    }

    /* A sheet is no ground for cards: its parts follow each other on it. */
    :host-context(ion-modal.bq-sheet) {
      section {
        border-radius: 0;
        background: none;
        box-shadow: none;
      }

      :is(h2, h3, h4) {
        font-size: 1.0625rem;
      }
    }
  `,
  template: `
    <section class="bq-section-card" [attr.aria-labelledby]="headingId">
      <ng-template #words>
        @if (icon()) {
          <ion-icon [name]="icon()" aria-hidden="true" />
        }
        <span>{{ heading() }}</span>
      </ng-template>
      <div class="top">
        @switch (shownLevel()) {
          @case (2) {
            <h2 class="bq-section-head" [id]="headingId">
              <ng-container [ngTemplateOutlet]="words" />
            </h2>
          }
          @case (3) {
            <h3 class="bq-section-head" [id]="headingId">
              <ng-container [ngTemplateOutlet]="words" />
            </h3>
          }
          @default {
            <h4 class="bq-section-head" [id]="headingId">
              <ng-container [ngTemplateOutlet]="words" />
            </h4>
          }
        }
        <ng-content select="[bqAction]" />
      </div>
      <div [class.bq-section-body]="!rows()"><ng-content /></div>
    </section>
  `,
})
export class DetailGroupComponent {
  public readonly heading = input.required<string>();
  /** The sign before the heading, an icon name; none without. */
  public readonly icon = input('');
  public readonly rows = input(false, { transform: booleanAttribute });
  /** A line sets its rows apart from the heading. */
  public readonly lined = input(true);
  /** The level of its heading where its page stands on its own. */
  public readonly headingLevel = input<2 | 3>(3);

  protected readonly large = largeTextOfApp();

  protected readonly shownLevel = shownLevel(this.headingLevel);
  protected readonly headingId = `detail-group-${nextId++}`;
}
