import { signal, Type, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import 'moment/locale/de';

import german from '../../../../assets/i18n/de.json';
import english from '../../../../assets/i18n/en.json';
import { AppClock } from '../../../../stores/core/app-clock';
import { TODAY } from './example-day';

/** A component that has the part in a `.page` as wide as this. */
interface Host {
  readonly width: WritableSignal<number>;
}

/** A box in whole pixels, counted from the top and from the start of the line. */
interface Place {
  readonly from: number;
  readonly to: number;
  readonly top: number;
  readonly bottom: number;
}

/** A part of the barista page as it is drawn, with the words and fonts of the app. */
export class PartOnPage<H extends Host> {
  private readonly locale = moment.locale();
  public readonly today = signal(TODAY);
  private fixture: ComponentFixture<H>;

  /** In German, whose words are the longest. */
  public async open(host: Type<H>): Promise<void> {
    TestBed.configureTestingModule({
      imports: [host],
      providers: [
        provideTranslateService(),
        { provide: AppClock, useValue: { today: this.today } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', german);
    translate.setTranslation('en', english);
    this.fixture = TestBed.createComponent(host);
    document.body.append(this.element);
    await this.fontsAreThere();
    await this.speak('de');
  }

  /** The host brings them along; until then the widths are those of another font. */
  private async fontsAreThere(): Promise<void> {
    for (const font of ['400 1rem Inter', '600 1rem "BQ Digits"']) {
      const [face] = await document.fonts.load(font);
      if (!face) {
        throw new Error(`The page has no ${font}`);
      }
    }
  }

  public close(): void {
    this.element.remove();
    document.documentElement.style.fontSize = '';
    moment.locale(this.locale);
  }

  public get host(): H {
    return this.fixture.componentInstance;
  }

  private get element(): HTMLElement {
    return this.fixture.nativeElement as HTMLElement;
  }

  public find(selector: string): HTMLElement {
    return this.element.querySelector<HTMLElement>(selector);
  }

  public all(selector: string): HTMLElement[] {
    return [...this.element.querySelectorAll<HTMLElement>(selector)];
  }

  public async drawn(): Promise<void> {
    await this.fixture.whenStable();
  }

  public async speak(language: 'de' | 'en'): Promise<void> {
    moment.locale(language);
    TestBed.inject(TranslateService).use(language);
    await this.drawn();
  }

  /** @param textSize that of the phone, in percent */
  public async resize(width: number, textSize = 100): Promise<void> {
    document.documentElement.style.fontSize = `${textSize}%`;
    this.host.width.set(width);
    await this.drawn();
  }

  public place(part: Element): Place {
    const page = this.find('.page').getBoundingClientRect();
    const { left, right, top, bottom } = part.getBoundingClientRect();
    const isMirrored = this.find('.page').dir === 'rtl';
    return {
      from: Math.round(isMirrored ? page.right - right : left - page.left),
      to: Math.round(isMirrored ? page.right - left : right - page.left),
      top: Math.round(top - page.top),
      bottom: Math.round(bottom - page.top),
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
