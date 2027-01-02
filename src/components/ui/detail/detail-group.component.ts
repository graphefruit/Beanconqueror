import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';

import { shownLevel } from '../../../app/settings/group/section-title.component';
import { refitOnResize } from '../../../classes/angular/refit-on-resize';
import { appTextScale } from '../../../classes/angular/text-scale';
import { largeTextOfApp } from '../cell-grid/large-text';

let nextId = 0;

/**
 * A group of the values of a detail as a card of its own (`.bq-section-card`) under its
 * heading, "Rezept" or "Mahlen", with a sign before the words if given: a region named by
 * the heading, so a screen reader can jump from group to group. What it holds as `rows`
 * goes from edge to edge below a line and brings its own padding; without the line (`lined`)
 * where words that belong to the heading, a strip of chips or a folded part come first. A
 * `single` value stands at the end of the line of the heading; where both do not fit it is a
 * group as any other. A short word at the end of the heading (`[bqTag]`) says what the group
 * is for, a key for all of it (`[bqAction]`, "Manage") stands beside the heading. The heading
 * goes a level down where the page stands below another title.
 */
@Component({
  selector: 'app-detail-group',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, NgTemplateOutlet],
  host: {
    '[class.bq-large]': 'large()',
    '[class.frozen]': "tone() === 'frozen'",
    '[class.rows]': 'rows()',
    '[class.lined]': 'rows() && lined()',
    '[class.single]': 'single() && !wraps()',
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

    :host(.frozen) .bq-section-head > ion-icon {
      color: var(--bq-ice);
    }

    :host(.rows) {
      section {
        overflow: hidden;
      }
    }

    :host(.lined) {
      .bq-section-head {
        padding-block-end: var(--bq-space-3);
        border-block-end: 1px solid var(--bq-card-line);
      }
    }

    /* A word at its end goes below the heading rather than break it. */
    :host(.bq-large) .bq-section-head {
      flex-wrap: wrap;
    }

    :host(.single) section {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0 var(--bq-space-3);
      min-height: 52px;
      padding: var(--bq-space-2) var(--bq-section-pad);

      .top {
        flex: 1 0 auto;
        max-width: 100%;
      }

      .bq-section-head,
      .bq-section-body {
        padding: 0;
      }
    }

    /* A sheet is no ground for cards: its parts follow each other on it. */
    :host-context(ion-modal.bq-sheet) {
      section {
        border-radius: 0;
        background: none;
        box-shadow: none;
      }

      .bq-section-head {
        font-size: 1.0625rem;
      }
    }
  `,
  template: `
    <ng-template #words>
      @if (icon()) {
        <ion-icon [name]="icon()" aria-hidden="true" />
      }
      <span [attr.aria-hidden]="said() ? 'true' : null">{{ heading() }}</span>
      @if (said()) {
        <span class="visually-hidden">{{ said() }}</span>
      }
      <ng-content select="[bqTag]" />
    </ng-template>
    <section #card class="bq-section-card" [attr.aria-labelledby]="headingId">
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
      <div #body [class.bq-section-body]="!rows()"><ng-content /></div>
    </section>
  `,
})
export class DetailGroupComponent {
  public readonly heading = input.required<string>();
  /** The heading as a screen reader says it, where it is short: "Own · 3". */
  public readonly said = input('');
  /** The sign before the heading, an icon name; none without. */
  public readonly icon = input('');
  /** Blue stands for frozen beans and for nothing else. */
  public readonly tone = input<'plain' | 'frozen'>('plain');
  public readonly rows = input(false, { transform: booleanAttribute });
  /** A line sets its rows apart from the heading. */
  public readonly lined = input(true);
  /** The level of its heading where its page stands on its own; 2 right below its bar. */
  public readonly headingLevel = input<2 | 3>(3);
  public readonly single = input(false, { transform: booleanAttribute });

  protected readonly large = largeTextOfApp();

  protected readonly shownLevel = shownLevel(this.headingLevel);
  protected readonly headingId = `detail-group-${nextId++}`;

  private readonly card = viewChild.required<ElementRef<HTMLElement>>('card');
  private readonly body = viewChild.required<ElementRef<HTMLElement>>('body');
  private readonly textScale = appTextScale();
  /** The single value did not fit beside the heading when last measured. */
  protected readonly wraps = signal(false);

  public constructor() {
    const fit = () => this.fit();
    afterRenderEffect(() => {
      this.heading();
      this.single();
      this.textScale();
      untracked(fit);
    });
    refitOnResize(this.card, fit);
    // The value it holds may change too.
    refitOnResize(this.body, fit);
    afterNextRender(() => {
      void document.fonts?.ready.then(fit);
    });
  }

  private fit(): void {
    if (!this.single()) {
      return;
    }
    const card = this.card().nativeElement;
    const host = card.parentElement;
    const wasSingle = host.classList.contains('single');
    host.classList.add('single');
    const heading = card.firstElementChild.getBoundingClientRect();
    const wraps =
      heading.height > 0 &&
      this.body().nativeElement.getBoundingClientRect().top >= heading.bottom;
    host.classList.toggle('single', wasSingle);
    this.wraps.set(wraps);
  }
}
