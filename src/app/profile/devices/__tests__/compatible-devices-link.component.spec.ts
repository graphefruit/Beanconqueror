import { Component, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { UIHelper } from '../../../../services/uiHelper';
import { CompatibleDevicesLinkComponent } from '../compatible-devices-link.component';

/** Brings the tokens and blocks of the app, whose text link this is. */
@Component({
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  template: '',
})
class LookComponent {}

describe('CompatibleDevicesLinkComponent', () => {
  let host: HTMLElement;

  afterEach(() => {
    document.documentElement.style.fontSize = '';
  });

  const show = async (
    width: number,
    fontSize: number,
    text = 'Kompatible Geräte auf beanconqueror.com',
  ) => {
    TestBed.configureTestingModule({
      imports: [CompatibleDevicesLinkComponent],
      providers: [
        provideTranslateService(),
        {
          provide: UIHelper,
          useValue: { openExternalWebpage: jasmine.createSpy() },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      DEVICES: {
        COMPATIBLE_DEVICES: text,
      },
    });
    translate.use('de');
    TestBed.createComponent(LookComponent);
    const fixture = TestBed.createComponent(CompatibleDevicesLinkComponent);
    host = fixture.nativeElement as HTMLElement;
    host.style.width = `${width}px`;
    host.classList.add('bq-page');
    document.documentElement.style.fontSize = `${fontSize}px`;
    fixture.detectChanges();
    await fixture.whenStable();
  };
  /** What is seen of the link, line by line. */
  const lines = () => {
    const words = document.createTreeWalker(
      host.querySelector('a'),
      NodeFilter.SHOW_TEXT,
    );
    const seen = new Map<number, string>();
    while (words.nextNode()) {
      const text = words.currentNode.textContent;
      for (let at = 0; at < text.length; at++) {
        const letter = document.createRange();
        letter.setStart(words.currentNode, at);
        letter.setEnd(words.currentNode, at + 1);
        const box = letter.getBoundingClientRect();
        if (box.width > 0) {
          const line = Math.round(box.bottom);
          seen.set(line, (seen.get(line) ?? '') + text[at]);
        }
      }
    }
    return [...seen.values()].map((line) => line.trim());
  };

  it('keeps its symbol after the last word when the link wraps on a narrow screen', async () => {
    // Narrower than the address at 200 % text.
    await show(177, 32);

    const link = host.querySelector('a');
    const icon = host.querySelector('ion-icon').getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(link);
    range.setEndBefore(host.querySelector('ion-icon'));
    const lastLine = [...range.getClientRects()]
      .filter((box) => box.width > 0)
      .sort((a, b) => a.bottom - b.bottom || a.right - b.right)
      .at(-1);

    expect(icon.width).toBeGreaterThanOrEqual(16);
    expect(icon.right).toBeLessThanOrEqual(host.getBoundingClientRect().right);
    // Right after the end of the last line of text, on that line.
    expect(icon.left - lastLine.right).toBeLessThanOrEqual(8);
    expect(icon.bottom).toBeGreaterThan(lastLine.top);
    expect(icon.top).toBeLessThan(lastLine.bottom);
  });

  it('breaks the address before its ending and only where it is wider than a line', async () => {
    await show(250, 32);
    expect(lines().slice(-2)).toEqual(['beanconqueror', '.com']);
    expect(host.querySelector('a').textContent.replace('\u2060', '')).toBe(
      'Kompatible Geräte auf beanconqueror.com',
    );
  });

  it('moves the address to the next line whole while it fits there', async () => {
    await show(250, 16);
    expect(lines()).toEqual(['Kompatible Geräte auf', 'beanconqueror.com']);
  });

  it('is a row of its own that is high enough to tap, its words underlined', async () => {
    await show(390, 16);
    const link = host.querySelector('a');
    expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    expect(
      getComputedStyle(host.querySelector('.word')).textDecorationLine,
    ).toBe('underline');
    expect(getComputedStyle(host.querySelector('.word')).fontSize).toBe('15px');
  });

  for (const [text, goesOn] of [
    ['Compatible devices on beanconqueror.com', 1],
    ['دستگاه‌های سازگار در beanconqueror.com', -1],
  ] as const) {
    it(`keeps the order of the words on a page from right to left: ${text}`, async () => {
      await show(600, 16, text);
      host.dir = 'rtl';
      const [first, second] = [...host.querySelectorAll('.word')].map(
        (word) => word.getBoundingClientRect().left,
      );
      expect(Math.sign(second - first)).toBe(goesOn);
    });
  }
});
