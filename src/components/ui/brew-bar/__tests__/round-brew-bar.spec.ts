import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import type {
  BrewBarButtons,
  SaveProgress,
} from '../../../../interfaces/brew/brew-bar';
import {
  BREW_BAR_CASES,
  type BrewBarCase,
} from '../../../../test-utils/brew-bar-cases';
import { BrewBarComponent } from '../brew-bar.component';

/** The bar of the new brew form, with the tokens, blocks and fonts of the app. */
@Component({
  imports: [BrewBarComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  styles: `
    /* As the body of the app. */
    .page {
      font-family: Inter;
      overflow-wrap: break-word;
    }
  `,
  template: `<div class="page" [style.width.px]="width()" [dir]="dir()">
    <app-brew-bar
      round
      [buttons]="buttons()"
      [clock]="clock()"
      [progress]="progress()"
      (pressed)="told.push($event)"
      (corrected)="told.push('correct ' + $event)"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(600);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly buttons = signal<BrewBarButtons>({
    phase: 'before',
    side: [],
    main: 'start',
  });
  public readonly clock = signal('0:24');
  public readonly progress = signal<SaveProgress | undefined>(undefined);
  public readonly told: string[] = [];
}

type Language = 'de' | 'en';

describe('BrewBarComponent, the round bar', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function line(): HTMLElement {
    return element().querySelector('.line');
  }

  function buttons(): HTMLButtonElement[] {
    return [...element().querySelectorAll('button')];
  }

  function button(action: string): HTMLButtonElement {
    return element().querySelector(`[data-action="${action}"]`);
  }

  function isOff(key: Element): boolean {
    return key.getAttribute('aria-disabled') === 'true';
  }

  /**
   * The texts in an element as a name is made of them: with a blank around each box that
   * is not one of the line, also where it is hidden.
   */
  function texts(node: Node, unless: string): string {
    if (!(node instanceof HTMLElement)) {
      return node.nodeType === Node.TEXT_NODE ? node.nodeValue : '';
    }
    const { display } = getComputedStyle(node);
    const isLeftOut = display === 'none' || node.matches(unless);
    const inside = isLeftOut
      ? ''
      : [...node.childNodes].map((child) => texts(child, unless)).join('');
    return display === 'inline' ? inside : ` ${inside} `;
  }

  function tidy(text: string): string {
    return text.replace(/\s+/g, ' ').trim();
  }

  /** What somebody sees on a button. */
  function word(key: Element): string {
    return tidy(texts(key, '.said'));
  }

  /** What a screen reader says of it. */
  function name(key: Element): string {
    const said = key.getAttribute('aria-label');
    return said ?? tidy(texts(key, '[aria-hidden="true"]'));
  }

  /** The bar as its cases write it. */
  function shown(): string {
    const [main, ...beside] = buttons()
      .map((key) => (isOff(key) ? `(${word(key)})` : word(key)))
      .reverse();
    return `${beside.reverse().join(' · ')} | ${main}`.trim();
  }

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  /** For another size of the bar or its text; it hears of that at the end of a frame. */
  async function resize(width: number, textSize = 16): Promise<void> {
    document.documentElement.style.fontSize = `${textSize}px`;
    host.width.set(width);
    await render();
    await new Promise((resolve) =>
      requestAnimationFrame(() => setTimeout(resolve)),
    );
  }

  async function show(
    bar: BrewBarButtons,
    language: Language = 'en',
  ): Promise<void> {
    TestBed.inject(TranslateService).use(language);
    host.buttons.set(bar);
    await render();
  }

  function caseOf(started: string): BrewBarCase {
    return BREW_BAR_CASES.find((bar) => bar.name.startsWith(started));
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideTranslateService()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.setTranslation('en', en);
    translate.use('en');
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.append(element());
    // The faces of the tokens, or the widths would be those of another font.
    for (const font of ['600 1rem Inter', '600 1rem "BQ Digits"']) {
      await document.fonts.load(font);
    }
    await resize(600);
  });

  afterEach(() => {
    element().remove();
    document.documentElement.style.fontSize = '';
    document.documentElement.classList.remove('bq-tablet');
  });

  describe('says what the table has for it', () => {
    for (const { name: moment, bar, german, english } of BREW_BAR_CASES) {
      it(moment, async () => {
        await show(bar, 'de');
        expect(shown()).toBe(german);
        await show(bar, 'en');
        expect(shown()).toBe(english);
      });
    }
  });

  describe('once somebody has tapped "Save"', () => {
    const AFTER: BrewBarButtons = {
      phase: 'done',
      side: ['tare', 'resume'],
      main: 'save',
    };
    const tick = () => element().querySelector('.tick');
    /** The key as it is drawn, once nothing in it moves any more. */
    const progress = async (now: SaveProgress | undefined) => {
      host.progress.set(now);
      await render();
      element()
        .getAnimations({ subtree: true })
        .forEach((animation) => animation.finish());
      const main = button('save') ?? button('start');
      const words = main.querySelector(':scope > span');
      return {
        ground: getComputedStyle(main).backgroundColor,
        words: getComputedStyle(words).opacity,
        ticks: main.querySelectorAll('.tick').length,
      };
    };

    it('stays pressed as long as the brew is stored, then a tick takes the place of the word', async () => {
      await show(AFTER);
      const { width } = button('save').getBoundingClientRect();
      const before = await progress(undefined);

      const runs = await progress('runs');
      expect([runs.words, runs.ticks]).toEqual(['1', 0]);
      expect(runs.ground).not.toBe(before.ground);

      expect(await progress('done')).toEqual({
        ...before,
        words: '0',
        ticks: 1,
      });
      expect(button('save').getBoundingClientRect().width).toBe(width);
      const [key, mark] = [button('save'), tick()].map((one) => {
        const { left, width: wide } = one.getBoundingClientRect();
        return left + wide / 2;
      });
      expect(mark).toBeCloseTo(key, 0);
    });

    it('shows nothing of it on another key, as "Save" stands in the head before a brew', async () => {
      await show({ phase: 'before', side: ['tare'], main: 'start' });
      const before = await progress(undefined);

      for (const now of ['runs', 'done'] as const) {
        expect(await progress(now))
          .withContext(now)
          .toEqual(before);
      }
    });
  });

  describe('is read out', () => {
    const NAMES: readonly [moment: string, de: string[], en: string[]][] = [
      [
        'before the start, with a scale',
        ['Tara, Waage tarieren', 'Start, Timer starten'],
        ['Tare scale', 'Start timer'],
      ],
      [
        'before the start of a program',
        ['Tara, Waage tarieren', 'Start, P1'],
        ['Tare scale', 'Start, P1'],
      ],
      [
        'before a shot that is started at the machine',
        ['Auf die Maschine warten, Meticulous'],
        ['Wait for the machine, Meticulous'],
      ],
      [
        'before the start at a machine whose shots',
        ['Tara, Waage tarieren', 'Timer starten', 'Brühung importieren'],
        ['Tare scale', 'Start timer', 'Import brew'],
      ],
      [
        'the same where the first weight',
        ['Tara, Waage tarieren', 'Auf die Waage warten', 'Brühung importieren'],
        ['Tare scale', 'Wait for the scale', 'Import brew'],
      ],
      [
        'starting, through the delay',
        ['Abbrechen', 'Start in 3'],
        ['Cancel', 'Start in 3'],
      ],
      [
        'in an espresso, its pre-infusion',
        [
          'Tara, Waage tarieren',
          'Preinfusion, Zeit jetzt setzen',
          'Fertig 0:24',
        ],
        ['Tare scale', 'Set pre-infusion time', 'Done 0:24'],
      ],
      [
        'in a pour over without a scale',
        [
          'Blooming, Zeit jetzt setzen',
          'Erster Tropfen, Zeit jetzt setzen',
          'Fertig 0:24',
        ],
        ['Set bloom time', 'Set first drip time', 'Done 0:24'],
      ],
      [
        'in an espresso without a scale',
        [
          'Preinfusion 0:09, Zeit ändern',
          'Erster Tropfen, Zeit jetzt setzen',
          'Fertig 0:24',
        ],
        ['Pre-infusion 0:09, change time', 'Set first drip time', 'Done 0:24'],
      ],
      [
        'after the brew',
        ['Tara, Waage tarieren', 'Timer fortsetzen', 'Speichern'],
        ['Tare scale', 'Resume timer', 'Save'],
      ],
    ];
    for (const [moment, german, english] of NAMES) {
      it(moment, async () => {
        await show(caseOf(moment).bar, 'de');
        expect(buttons().map(name)).toEqual(german);
        await show(caseOf(moment).bar, 'en');
        expect(buttons().map(name)).toEqual(english);
      });
    }

    it('by a name with the word that stands there, for whoever says it to press it', async () => {
      for (const width of [600, 200]) {
        await resize(width);
        for (const language of ['de', 'en'] as const) {
          for (const { bar } of BREW_BAR_CASES) {
            await show(bar, language);
            for (const key of buttons()) {
              const seen = word(key)
                .replace(/^\d+:\d+ /, '')
                .replace(' · ', ' ')
                .toLowerCase();
              // "Start P1" is said with a comma in it.
              const said = name(key).replace(/, P1/, ' P1').toLowerCase();
              expect(said).withContext(`${width} ${language}`).toContain(seen);
            }
          }
        }
      }
    });
  });

  describe('pressed', () => {
    it('tells which button it was', async () => {
      await show(caseOf('waiting for the first weight').bar);
      buttons().forEach((key) => key.click());
      expect(host.told).toEqual(['tare', 'stopWaiting', 'startNow']);
    });

    it('sets a mark, and leads to it once it is set', async () => {
      await show(caseOf('in an espresso without a scale').bar);
      button('drip').click();
      button('bloom').click();
      expect(host.told).toEqual(['drip', 'correct bloom']);
      expect(button('bloom').getAttribute('aria-haspopup')).toBe('dialog');
      expect(button('drip').hasAttribute('aria-haspopup')).toBeFalse();
    });

    it('does nothing where the button only keeps its place or says what is waited for', async () => {
      await show(caseOf('in a brew whose scale is away').bar);
      button('tare').click();
      await show(caseOf('starting, through the delay').bar);
      button('start').click();
      expect(host.told).toEqual([]);
    });
  });

  describe('keeps the focus', () => {
    it('on the main button from the start to the end of a brew', async () => {
      await show(caseOf('before the start, with a scale').bar);
      const main = button('start');
      main.focus();
      for (const moment of [
        'starting, while the scale is tared',
        'starting, through the delay',
        'in an espresso, its pre-infusion',
        'after the brew',
      ]) {
        await show(caseOf(moment).bar);
        expect(document.activeElement).withContext(moment).toBe(main);
      }
      expect(main.getAttribute('data-action')).toBe('save');
    });

    it('in the place of the marks, where one follows the other', async () => {
      await show(caseOf('in a pour over, both times').bar);
      const key = button('bloom');
      key.focus();
      await show(caseOf('in a pour over, once the bloom').bar);
      expect(document.activeElement).toBe(key);
      expect(key.getAttribute('data-action')).toBe('drip');
    });

    it('by handing it to the main button when the one that has it goes', async () => {
      await show(caseOf('after the brew').bar);
      button('resume').focus();
      await show(caseOf('in an espresso whose first drip the scale has').bar);
      expect(document.activeElement).toBe(button('finish'));

      await show(caseOf('waiting for the first weight').bar);
      button('stopWaiting').focus();
      await show(caseOf('before the start, where the first weight').bar);
      expect(document.activeElement).toBe(button('waitForScale'));
    });

    it('where it is while the others come and go', async () => {
      await show(caseOf('in an espresso whose first drip the scale is').bar);
      const tare = button('tare');
      tare.focus();
      await show(caseOf('in a brew whose scale is away').bar);
      expect(document.activeElement).toBe(tare);
      expect(isOff(tare)).toBeTrue();
    });
  });

  describe('fits its line', () => {
    const DRIP_SET = 'in an espresso whose first drip the scale has';
    const BOTH_MARKS = 'in a pour over without a scale';

    function box(key: Element): DOMRect {
      return key.getBoundingClientRect();
    }

    /** The looks of the bar from one width to another, in the order they come. */
    async function narrowed(from: number, to: number): Promise<string[]> {
      const looks: string[] = [];
      for (let width = from; width >= to; width -= 15) {
        await resize(width);
        const main = buttons().at(-1);
        const isBelow = box(main).top > box(buttons()[0]).top;
        const isBroken = !isBelow && box(main).height > 48;
        const isPlain =
          main.querySelector('ion-icon')?.checkVisibility() === false;
        const look = [
          shown(),
          ...(isPlain ? ['no sign'] : []),
          ...(isBroken ? ['in two lines'] : []),
          ...(isBelow ? ['below'] : []),
        ].join(', ');
        if (!looks.includes(look)) {
          looks.push(look);
        }
      }
      return looks;
    }

    /** Whether each button lies in the bar with all of its text. */
    function isWhole(): boolean {
      const { left, right } = box(line());
      const text = element().querySelector('.main > span');
      return (
        text.scrollWidth <= text.clientWidth + 1 &&
        buttons().every((key) => {
          const { left: from, right: to, height } = box(key);
          return from >= left && to <= right && height >= 48;
        })
      );
    }

    it('with 48 high buttons in the 68 of the bar', async () => {
      await show(caseOf(DRIP_SET).bar);
      expect(box(line()).height).toBe(68);
      expect(buttons().map((key) => key.offsetHeight)).toEqual([48, 48, 48]);
      expect(buttons()[0].offsetWidth).toBe(72);
    });

    it('with a shorter word below the time first, then without the time on "Done"', async () => {
      await show(caseOf(DRIP_SET).bar, 'de');
      expect((await narrowed(450, 230)).slice(0, 3)).toEqual([
        'Tara · 0:06 Erster Tropfen | Fertig · 0:24',
        'Tara · 0:06 Tropfen | Fertig · 0:24',
        'Tara · 0:06 Tropfen | Fertig',
      ]);
      expect(buttons().map(name)).toEqual([
        'Tara, Waage tarieren',
        'Erster Tropfen 0:06, Zeit ändern',
        'Fertig',
      ]);
    });

    it('with shorter words on the main button, then without its sign, before they break', async () => {
      await show(caseOf('before the start, where the first weight').bar, 'de');
      expect((await narrowed(390, 190)).slice(0, 4)).toEqual([
        'Tara | Auf die Waage warten',
        'Tara | Auf Waage warten',
        'Tara | Auf Waage warten, no sign',
        'Tara | Auf Waage warten, no sign, in two lines',
      ]);
    });

    it('with "Import brew" in two lines and the others as high', async () => {
      const { bar } = caseOf('before the start at a machine whose shots');
      await show(bar, 'de');
      expect((await narrowed(450, 330)).slice(0, 2)).toEqual([
        'Tara · Timer | Brühung importieren',
        'Tara · Timer | Brühung importieren, in two lines',
      ]);
      expect(new Set(buttons().map((key) => key.offsetHeight)).size).toBe(1);
    });

    // On every iPhone 1rem is 17 px at the usual text size.
    for (const [width, textSize] of [
      [390, 17],
      [360, 16],
      [320, 16],
    ]) {
      it(`with "Wait for the scale" beside "Import brew" at ${width} and ${textSize} px, too`, async () => {
        await resize(width, textSize);
        await show(caseOf('the same where the first weight').bar, 'de');
        expect(shown()).toBe('Tara · Warten | Brühung importieren');
        expect(name(button('waitForScale'))).toBe('Auf die Waage warten');
        expect(box(line()).height).toBeLessThan(80);
      });
    }

    it('with its words clear of the round edge, and close to it before the time on "Done" goes', async () => {
      const room = () => getComputedStyle(buttons()[1]).paddingInlineStart;
      await resize(375, 17);
      await show(caseOf('after the brew').bar, 'de');
      expect(room()).toBe('9px');

      await resize(320);
      expect(room()).toBe('9px');
      await show(caseOf('in a pour over, both times').bar, 'de');
      expect(shown()).toBe('Tara · Blooming | Fertig · 0:24');
      expect(room()).toBe('6px');
    });

    it('with the main button below the others where nothing else helps', async () => {
      await show(caseOf(BOTH_MARKS).bar, 'de');
      expect((await narrowed(450, 200)).at(-1)).toBe(
        'Blooming · Tropfen | Fertig · 0:24, below',
      );
      const [bloom, drip, finish] = buttons().map(box);
      expect(bloom.top).toBe(drip.top);
      expect(finish.width).toBeCloseTo(drip.right - bloom.left, 0);
    });

    for (const textSize of [16, 24, 32]) {
      it(`with every bar of the table on a phone, its text ${textSize} px high`, async () => {
        for (const language of ['de', 'en'] as const) {
          for (const width of [390, 320]) {
            await resize(width, textSize);
            for (const { name: moment, bar } of BREW_BAR_CASES) {
              await show(bar, language);
              expect(isWhole())
                .withContext(`${moment}, ${width} wide, ${language}`)
                .toBeTrue();
            }
          }
        }
      });
    }

    it('and measures again only for what is longer or shorter', async () => {
      host.clock.set('0:01');
      await show(caseOf(DRIP_SET).bar);
      const measured = spyOn(line().classList, 'remove').and.callThrough();

      host.clock.set('0:02');
      await show({ ...caseOf(DRIP_SET).bar });
      expect(measured).not.toHaveBeenCalled();

      host.clock.set('10:00');
      await render();
      expect(measured).toHaveBeenCalled();
    });
  });

  for (const [screen, isTablet, width, from] of [
    ['an upright tablet', true, 768, 84],
    ['a phone on its side', false, 844, 122],
  ] as const) {
    it(`stands in the column of the form on ${screen}`, async () => {
      document.documentElement.classList.toggle('bq-tablet', isTablet);
      await show(caseOf('after the brew').bar);
      await resize(width);
      const { left } = line().getBoundingClientRect();
      const [first, last] = [buttons().at(0), buttons().at(-1)];
      expect(first.getBoundingClientRect().left - left).toBe(from);
      expect(last.getBoundingClientRect().right - left).toBe(from + 600);
    });
  }

  it('is mirrored where text runs from right to left, but not a time', async () => {
    host.dir.set('rtl');
    await show(caseOf('in an espresso whose first drip the scale has').bar);
    const lefts = buttons().map((key) => key.getBoundingClientRect().left);
    expect([...lefts].sort((a, b) => b - a)).toEqual(lefts);
    const time = element().querySelector('.time');
    expect(getComputedStyle(time).direction).toBe('ltr');
  });
});
