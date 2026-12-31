import { signal, Type } from '@angular/core';

import moment from 'moment';

import 'moment/locale/de';

import { AppClock } from '../../../../stores/core/app-clock';
import {
  DrawnPart,
  type PageOfPart,
  type Place,
} from '../../../../test-utils/drawn-part';
import { TODAY } from './example-day';

/** A part of the barista page as it is drawn, on the day of its examples. */
export class PartOnPage<H extends PageOfPart> extends DrawnPart<H> {
  private readonly locale = moment.locale();
  public readonly today = signal(TODAY);

  public override open(host: Type<H>): Promise<void> {
    return super.open(host, [
      { provide: AppClock, useValue: { today: this.today } },
    ]);
  }

  public override close(): void {
    super.close();
    moment.locale(this.locale);
  }

  public override async speak(language: 'de' | 'en'): Promise<void> {
    moment.locale(language);
    await super.speak(language);
  }

  /** In whole pixels. */
  public override place(part: Element): Place {
    const { from, to, top, bottom } = super.place(part);
    return {
      from: Math.round(from),
      to: Math.round(to),
      top: Math.round(top),
      bottom: Math.round(bottom),
    };
  }

  /** The height on which the letters of a part stand, in parts of a pixel. */
  public baseline(part: HTMLElement): number {
    const mark = document.createElement('span');
    mark.style.display = 'inline-block';
    part.append(mark);
    const { bottom } = mark.getBoundingClientRect();
    mark.remove();
    return bottom;
  }

  /** The parts with this selector, line by line from the top; each line from its start. */
  public lines(selector: string): string[] {
    const found = new Map<number, HTMLElement[]>();
    for (const part of this.all(selector)) {
      const { top } = this.place(part);
      found.set(top, [...(found.get(top) ?? []), part]);
    }
    return [...found]
      .sort(([a], [b]) => a - b)
      .map(([, parts]) =>
        parts
          .sort((a, b) => this.place(a).from - this.place(b).from)
          .map((part) => wordsOf(part))
          .join(' | '),
      );
  }

  /** Whether all that a part holds lies within the page. */
  public fits(): boolean {
    const { to } = this.place(this.find('.page'));
    return this.all('.page *').every((part) => {
      const place = this.place(part);
      return place.from >= 0 && place.to <= to;
    });
  }
}

/** What somebody sees in a part, word by word. */
export function wordsOf(part: Element): string {
  const texts = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
  const words: string[] = [];
  while (texts.nextNode()) {
    words.push(texts.currentNode.nodeValue);
  }
  return words.join(' ').replace(/\s+/g, ' ').trim();
}
