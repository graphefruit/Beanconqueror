import {
  EnvironmentProviders,
  Provider,
  Type,
  WritableSignal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideIonicAngular } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import german from '../assets/i18n/de.json';
import english from '../assets/i18n/en.json';

/** A component that has the part in a `.page` as wide as this, drawn with `drawn-part.scss`. */
export interface PageOfPart {
  readonly width: WritableSignal<number>;
}

/** A box in tenths of a pixel, counted from the top and from the start of the line. */
export interface Place {
  readonly from: number;
  readonly to: number;
  readonly top: number;
  readonly bottom: number;
}

/** A part of a screen as it is drawn, with the words and the fonts of the app. */
export class DrawnPart<H extends PageOfPart> {
  private fixture: ComponentFixture<H>;

  /** In German, whose words are the longest. */
  public async open(
    host: Type<H>,
    providers: readonly (Provider | EnvironmentProviders)[] = [],
  ): Promise<void> {
    TestBed.configureTestingModule({
      imports: [host],
      providers: [
        // Without a mode, which another test may or may not have set before, the parts of
        // Ionic have no styles and grow with their words.
        provideIonicAngular({ mode: 'md' }),
        provideTranslateService(),
        ...providers,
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
    for (const font of ['1rem Inter', '600 1rem "BQ Digits"']) {
      const [face] = await document.fonts.load(font);
      if (!face) {
        throw new Error(`The page has no ${font}`);
      }
    }
  }

  public close(): void {
    this.element.remove();
    document.documentElement.style.fontSize = '';
  }

  public get host(): H {
    return this.fixture.componentInstance;
  }

  private get element(): HTMLElement {
    return this.fixture.nativeElement as HTMLElement;
  }

  public find<E extends HTMLElement = HTMLElement>(selector: string): E {
    const found = this.element.querySelector<E>(selector);
    if (!found) {
      throw new Error(`There is no ${selector}`);
    }
    return found;
  }

  public all<E extends HTMLElement = HTMLElement>(selector: string): E[] {
    return [...this.element.querySelectorAll<E>(selector)];
  }

  public async drawn(): Promise<void> {
    await this.fixture.whenStable();
  }

  public async speak(language: 'de' | 'en'): Promise<void> {
    TestBed.inject(TranslateService).use(language);
    await this.drawn();
  }

  /** @param textSize that of the phone, in percent */
  public async resize(width: number, textSize = 100): Promise<void> {
    await withoutResizeNotice(async () => {
      document.documentElement.style.fontSize = `${textSize}%`;
      this.host.width.set(width);
      await this.drawn();
      // What follows its own size is told of it only with the next frame.
      for (let frame = 0; frame < 2; frame++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      await this.drawn();
    });
  }

  public place(part: Element | string): Place {
    const element = typeof part === 'string' ? this.find(part) : part;
    const page = this.find('.page').getBoundingClientRect();
    const { left, right, top, bottom } = element.getBoundingClientRect();
    const isMirrored = this.find('.page').dir === 'rtl';
    const tenths = (length: number) => Math.round(length * 10) / 10;
    return {
      from: tenths(isMirrored ? page.right - right : left - page.left),
      to: tenths(isMirrored ? page.right - left : right - page.left),
      top: tenths(top - page.top),
      bottom: tenths(bottom - page.top),
    };
  }

  /** What lies on top in the middle of a place of the page. */
  public at(from: number, top: number): Element {
    const page = this.find('.page').getBoundingClientRect();
    return document.elementFromPoint(page.left + from, page.top + top);
  }
}

/**
 * A part that measures itself as it is told its size may change it, and the browser reports
 * that as an error of the page. The app takes it for none either; any other one still counts.
 */
async function withoutResizeNotice(draw: () => Promise<void>): Promise<void> {
  await jasmine.spyOnGlobalErrorsAsync(async (errors) => {
    await draw();
    for (const [error] of errors.calls.allArgs() as [string | Error][]) {
      if (!String(error).includes('ResizeObserver loop')) {
        fail(error);
      }
    }
  });
}
