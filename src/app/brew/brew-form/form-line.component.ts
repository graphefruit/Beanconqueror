import { NgTemplateOutlet } from '@angular/common';
import {
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';

import { refitOnResize } from '../../../classes/angular/refit-on-resize';
import { HeadLineComponent } from '../../../components/header/head-line.component';
import { fitLine } from '../../../components/ui/brew-bar/fit-line';
import type { HeadLine } from './head-line';
import type { Told } from './told';

/** What it does without as long as its words do not fit into one line. */
const STEPS = ['short-words', 'wraps'] as const;

function joined(...parts: readonly (string | undefined)[]): string {
  return parts.filter((part) => !!part).join(', ');
}

/**
 * The line below the title of the form: where the values come from, that the brew is recorded, or
 * when it was made. It stands in the title row, and `below` that on the plate where the text is so
 * large that not even its short words have room beside "Save": so the row is as high before the
 * start as after it. The form draws it in both places, and one of them is seen.
 */
@Component({
  selector: 'app-form-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HeadLineComponent, NgTemplateOutlet],
  host: { '[class.below]': 'below()' },
  template: `
    <div #room class="room"></div>
    @if (line().leadsTo; as leadsTo) {
      <app-head-line
        [class.live]="leadsTo.do === 'live'"
        [opens]="leadsTo.do === 'open'"
        (pressed)="told.emit(leadsTo)"
        ><ng-container [ngTemplateOutlet]="text"
      /></app-head-line>
    } @else {
      <ng-container [ngTemplateOutlet]="text" />
    }
    <ng-template #text>
      <span [class.recording]="line().isRecording">
        <span [class.long]="!!short()" [textContent]="words()"></span>
        @if (short(); as short) {
          <span class="short" [textContent]="short"></span>
        }
      </span>
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
      hyphens: manual;
      white-space: nowrap;
      /* What can be tapped of it reaches so far beyond the words: that is no room they lack. */
      margin-inline-end: calc(-1.5 * var(--bq-space-1));
      padding-inline-end: calc(1.5 * var(--bq-space-1));
    }

    :host(.below) {
      display: none;
      margin-inline-end: 0;
      padding: calc(1.5 * var(--bq-space-1)) var(--bq-space-3) 0;
      font-size: var(--bq-type-label);
      /* Close below it are the names on the plate, so it is a target by itself. */
      line-height: max(var(--bq-space-6), 1em * var(--bq-leading-subhead));
      color: var(--bq-text-secondary);
    }

    /* The short words and "Save" side by side, which grow with the text, and what stands around
       them, which does not. */
    @container (max-width: calc(112px + 12.75em)) {
      :host {
        display: none;
      }

      :host(.below) {
        display: block;
      }
    }

    /* It is measured again as this gets another width: with the line, or with its text. */
    .room {
      width: calc(100% - 1em);
    }

    .short,
    :host(.short-words) .long {
      display: none;
    }

    :host(.short-words) .short {
      display: inline;
    }

    :host(.wraps) {
      white-space: normal;
    }

    .live {
      font-weight: 600;
      color: var(--bq-text-primary);
    }

    .recording::before {
      content: '';
      display: inline-block;
      width: var(--bq-space-2);
      height: var(--bq-space-2);
      margin-inline-end: calc(var(--bq-space-1) * 1.75);
      border-radius: 50%;
      background: var(--bq-text-accent);
    }
  `,
})
export class FormLineComponent {
  public readonly line = input.required<HeadLine>();
  /** On the plate, below the title row. */
  public readonly below = input(false, { transform: booleanAttribute });
  public readonly told = output<Told>();

  protected readonly words = computed(() => {
    const { text, without } = this.line();
    return joined(text, without);
  });
  /** The same with less; '' where there is no shorter one. */
  protected readonly short = computed(() => {
    const { text, short, without } = this.line();
    return !short || short === text ? '' : joined(short, without);
  });

  private readonly room = viewChild.required<ElementRef<HTMLElement>>('room');

  public constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const fit = () => fitLine(host, host, STEPS);
    afterRenderEffect(() => {
      this.line();
      fit();
    });
    refitOnResize(this.room, fit);
    // Runs before the line is drawn anew without its key, which would take the focus along.
    effect(() => {
      if (!this.line().leadsTo && host.contains(document.activeElement)) {
        host.closest('.bq-page')?.querySelector('h1')?.focus();
      }
    });
  }
}
