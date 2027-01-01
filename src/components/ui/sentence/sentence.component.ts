import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import type { Sentence, SentencePart } from '../../../interfaces/i18n/sentence';

interface ShownPart {
  readonly look: 'words' | 'strong' | 'figure' | 'sign';
  readonly text: string;
  readonly unit: string;
}

function shownPart(part: SentencePart): ShownPart {
  if (typeof part === 'string') {
    return { look: 'words', text: part, unit: '' };
  }
  if ('sign' in part) {
    return { look: 'sign', text: part.sign, unit: '' };
  }
  return 'strong' in part
    ? { look: 'strong', text: part.strong, unit: '' }
    : { look: 'figure', text: part.number, unit: part.unit };
}

/** What stands between two dots: "Control · Slot 12" is two groups. */
function groupsOf(sentence: Sentence): SentencePart[][] {
  const groups: SentencePart[][] = [[]];
  for (const part of typeof sentence === 'string' ? [sentence] : sentence) {
    const [first, ...next] =
      typeof part === 'string' ? part.split(' · ') : [part];
    groups.at(-1).push(first);
    groups.push(...next.map((text) => [text]));
  }
  return groups;
}

/**
 * A sentence with its numbers in the digits of values (`.bq-figure`) and its strong
 * words, in the size and colour of the text around it: "The app stops at 36 g".
 *
 * What a dot parts, "Control · Slot 12 · Gentle & Sweet", stays together as far as there
 * is room, and the dot goes where the line breaks (`.bq-dot`); a screen reader hears a
 * comma.
 */
@Component({
  selector: 'app-sentence',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (group of groups(); track $index) {
      @if (!$first) {
        <span class="bq-dot"><span class="visually-hidden">,</span>&ngsp;</span>
      }
      <!-- Bound, as a line break around a text here would be a space in it. -->
      <span [class.part]="$count > 1">
        @for (part of group; track $index) {
          @switch (part.look) {
            @case ('figure') {
              <span class="bq-figure">
                <span [textContent]="part.text"></span>
                @if (part.unit) {
                  <small [textContent]="' ' + part.unit"></small>
                }
              </span>
            }
            @case ('strong') {
              <b [textContent]="part.text"></b>
            }
            @case ('sign') {
              <span aria-hidden="true" [textContent]="part.text"></span>
            }
            @default {
              <span [textContent]="part.text"></span>
            }
          }
        }
      </span>
    }
  `,
  styles: `
    /*
     * A little larger than the words, as these digits are narrow. And one of them: apart
     * from them it would change its place in an English text on a page from right to left.
     */
    :host .bq-figure {
      color: var(--bq-sentence-figure-color, inherit);
      font-size: var(--bq-sentence-figure, 1.0625em);
      font-weight: var(--bq-sentence-figure-weight, 600);
      padding-inline-start: var(--bq-sentence-figure-pad, 0);
      line-height: 1;
      unicode-bidi: embed;
    }

    b {
      font-weight: 600;
    }

    .part {
      display: inline-block;
      max-width: 100%;
    }
  `,
})
export class SentenceComponent {
  public readonly text = input.required<Sentence>();

  protected readonly groups = computed(() =>
    groupsOf(this.text()).map((group) => group.map(shownPart)),
  );
}
