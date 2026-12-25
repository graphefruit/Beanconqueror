import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';

import type { BrewReading } from '../../../../brew-session/brew-session';
import { appLanguage, appText } from '../../../../services/i18n/app-language';
import {
  liveValueSaid,
  liveValueText,
} from '../../../../stores/brews/live-view-rules';
import { NO_VALUE } from '../../../../stores/core/number-text';
import { figureWidth, REST_SIZE } from './figure-width';
import { writeText } from './frame-writer';
import { LineNameComponent } from './line-name.component';
import type { FigureText, ReadingFacts, ReadingPlace } from './reading-place';

/**
 * A value of a brew at its place: the number, its unit, and below that what it is. Only what
 * stands around the number is rendered. The number itself is written straight into the page,
 * so a reading causes no render pass, and one that stays the same costs nothing.
 *
 * Another digit moves nothing beside it: as long as the brew is `running`, the unit keeps
 * clear of the longest number that has stood there. With `fit` the place has a width of its
 * own, `--place`, and a number too long for it is drawn smaller.
 */
@Component({
  selector: 'app-reading',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LineNameComponent, NgTemplateOutlet],
  host: {
    '[class.fit]': 'fit()',
    '[class.quiet]': 'place().isQuiet',
    '[class.towards]': 'numberInName() !== undefined',
    '[style.--number]': 'numberInName()',
    '[style.--rest-size]': 'restSize',
  },
  templateUrl: './reading.component.html',
  styleUrl: './reading.component.scss',
})
export class ReadingComponent {
  public readonly place = input.required<ReadingPlace>();
  public readonly running = input(false);
  public readonly fit = input(false, { transform: booleanAttribute });
  /** Told of a place with a `tap` alone. */
  public readonly tapped = output();

  protected readonly restSize = REST_SIZE;
  /** "1 : 1.8" is no number to a screen reader, so what it says is written as well. */
  protected readonly isSaid = computed(() => this.place().value === 'ratio');
  /** How wide the "1 : 2" of "of 1 : 2" is, in font sizes. */
  protected readonly numberInName = computed(() => {
    const { name } = this.place();
    const parts = typeof name === 'string' ? [] : name;
    const widths = parts.flatMap((part) =>
      typeof part === 'object' && 'number' in part
        ? [figureWidth({ text: part.number })]
        : [],
    );
    return widths.length > 0 ? Math.max(...widths) : undefined;
  });

  private readonly language = appLanguage();
  private readonly text = appText();
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly number =
    viewChild.required<ElementRef<HTMLElement>>('number');
  private readonly rest = viewChild.required<ElementRef<HTMLElement>>('rest');
  private readonly said = viewChild<ElementRef<HTMLElement>>('said');
  /** Of the number, in font sizes. */
  private width = 0;

  /** What a reading has of its value, a dash where nobody sends it. */
  public show(reading: BrewReading, readingFacts: ReadingFacts): void {
    const { value, isAway } = this.place();
    if (value !== 'time') {
      const facts = { ...readingFacts, language: this.language() };
      this.write({
        text: isAway ? NO_VALUE : liveValueText(value, reading, facts),
        said: liveValueSaid(value, reading, facts, this.text),
      });
    }
  }

  public write(figure: FigureText): void {
    writeText(this.number().nativeElement, figure.text);
    writeText(this.rest().nativeElement, figure.rest ?? '');
    const said = this.said();
    if (said) {
      writeText(said.nativeElement, figure.said ?? '');
    }
    this.widen(figureWidth(figure));
  }

  /** Only another number of digits comes as far as the page. */
  private widen(needed: number): void {
    const holds = this.running() && !this.fit();
    const width = holds ? Math.max(this.width, needed) : needed;
    if (width !== this.width) {
      this.width = width;
      this.host.style.setProperty('--width', String(width));
    }
  }
}
