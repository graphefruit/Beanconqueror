import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { DetailHeadComponent } from '../../detail/detail-head.component';
import { ValuePair, ValueRowComponent } from '../value-row.component';

@Component({
  imports: [ValueRowComponent],
  template: `<app-value-row [values]="values()" />`,
})
class HostComponent {
  public readonly values = signal<readonly ValuePair[]>([
    { label: 'BREWS', value: '12' },
    { label: 'LAST', value: '–' },
  ]);
}

@Component({
  imports: [ValueRowComponent],
  styles: ':host { display: block; font: 16px sans-serif; }',
  template: `<app-value-row [values]="values" />`,
})
class WideHostComponent {
  public readonly values: readonly ValuePair[] = [
    { label: 'Brews', value: '5' },
    { label: 'Last used on this grinder', value: '26.02.2026' },
    { label: 'Grind', value: '40' },
  ];
}

describe('ValueRowComponent', () => {
  it('shows each value under its translated label, in order', async () => {
    TestBed.configureTestingModule({
      providers: [provideTranslateService()],
      imports: [HostComponent],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', { BREWS: 'Brühungen', LAST: 'Zuletzt' });
    translate.use('de');
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const pairs = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('.pair'),
    ].map((pair) => (pair as HTMLElement).innerText.replace(/\s+/g, ' '));
    expect(pairs).toEqual(['Brühungen 12', 'Zuletzt –']);

    fixture.componentInstance.values.set([{ label: 'BREWS', value: '13' }]);
    fixture.detectChanges();
    expect(
      (fixture.nativeElement as HTMLElement).querySelectorAll('.pair').length,
    ).toBe(1);
  });

  // The row of a mill card at 390 and 320 (less the gutters): one label wraps.
  for (const width of [358, 288]) {
    it(`keeps the values of a row on one line at ${width}px`, async () => {
      TestBed.configureTestingModule({
        providers: [provideTranslateService()],
        imports: [WideHostComponent],
      });
      const fixture = TestBed.createComponent(WideHostComponent);
      const element = fixture.nativeElement as HTMLElement;
      element.style.width = `${width}px`;
      fixture.detectChanges();
      await fixture.whenStable();
      const top = (selector: string) =>
        [...element.querySelectorAll(selector)].map(
          (node) => node.getBoundingClientRect().top,
        );
      // The height of the text, not of the label box, which the row stretches.
      const heights = [...element.querySelectorAll('.label')].map((node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getBoundingClientRect().height;
      });
      expect(Math.max(...heights)).toBeGreaterThan(Math.min(...heights) * 1.5);
      expect(new Set(top('.label')).size).toBe(1);
      expect(new Set(top('.value')).size).toBe(1);
    });
  }

  it('says a value as it is given for a screen reader, the shown one hidden from it', async () => {
    TestBed.configureTestingModule({
      providers: [provideTranslateService()],
      imports: [HostComponent],
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.values.set([
      { label: 'GH', value: '150 ppm', said: '150 ppm as calcium carbonate' },
    ]);
    fixture.detectChanges();
    const value = (fixture.nativeElement as HTMLElement).querySelector(
      '.value',
    );
    expect(value?.querySelector('[aria-hidden="true"]')?.textContent).toBe(
      '150 ppm',
    );
    expect(value?.querySelector('.visually-hidden')?.textContent).toBe(
      '150 ppm as calcium carbonate',
    );
  });

  it('sets a value in the digits font, a rating with its star in brass', async () => {
    TestBed.configureTestingModule({
      providers: [provideTranslateService()],
      imports: [HostComponent],
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.values.set([
      { label: 'BREWS', value: '12' },
      { label: 'RATING', value: '4.5', star: true },
    ]);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    host.style.setProperty('--bq-font-family-digits', 'Digits');
    host.style.setProperty('--bq-brass', 'rgb(1, 2, 3)');
    host.style.color = 'rgb(4, 5, 6)';
    const [brews, rating] = host.querySelectorAll('.value');

    expect(getComputedStyle(brews).fontFamily).toBe('Digits');
    expect(brews.querySelector('.star')).toBeNull();
    expect(rating.textContent).toBe('★ 4.5');
    expect(getComputedStyle(rating).color).toBe('rgb(4, 5, 6)');
    expect(getComputedStyle(rating.querySelector('.star')).color).toBe(
      'rgb(1, 2, 3)',
    );
  });

  it('keeps a date in the font of text', async () => {
    TestBed.configureTestingModule({
      providers: [provideTranslateService()],
      imports: [HostComponent],
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.values.set([
      { label: 'LAST', value: '26.02.2026', date: true },
      { label: 'DRY', value: '26.02.2026', said: '26 February', date: true },
      { label: 'BREWS', value: '12' },
    ]);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    host.style.setProperty('--bq-font-family-digits', 'Digits');
    host.style.fontFamily = 'Text';

    expect(
      [...host.querySelectorAll('.value')].map(
        (value) => getComputedStyle(value).fontFamily,
      ),
    ).toEqual(['Text', 'Text', 'Digits']);
  });
});

/** The head of a detail with its values, in the tokens of the app. */
@Component({
  imports: [DetailHeadComponent, ValueRowComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  // The class of the app (app.scss), which tests do not load.
  styles: '.visually-hidden { position: absolute; }',
  template: `<div [style.width.px]="width()">
    <app-detail-head name="EK43">
      <app-value-row bqBelow inHead [values]="values()" />
    </app-detail-head>
  </div>`,
})
class HeadHostComponent {
  public readonly width = signal(390);
  public readonly values = signal<readonly ValuePair[]>([
    { label: 'Brühungen', value: '187' },
    {
      label: 'Gesamthärte',
      value: '8,5',
      unit: '°dH',
      said: '8,5 Grad deutscher Härte',
    },
    { label: 'Zuletzt verwendet', value: '26.02.2026', date: true },
  ]);
}

describe('ValueRowComponent in the dark head', () => {
  let fixture: ComponentFixture<HeadHostComponent>;

  async function show(
    width: number,
    values?: readonly ValuePair[],
  ): Promise<HTMLElement> {
    refreshTextScale(document);
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    fixture = TestBed.createComponent(HeadHostComponent);
    fixture.componentInstance.width.set(width);
    if (values) {
      fixture.componentInstance.values.set(values);
    }
    document.body.append(fixture.nativeElement as HTMLElement);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  /** A change of the width is heard after the layout. */
  async function nextFrames(): Promise<void> {
    for (let frame = 0; frame < 2; frame++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    await fixture.whenStable();
  }

  const boxes = (host: HTMLElement, selector: string) =>
    [...host.querySelectorAll(selector)].map((each) =>
      each.getBoundingClientRect(),
    );

  afterEach(() => {
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);
  });

  it('shows each value of 28 over its label, which is read first, a line between them', async () => {
    const host = await show(390);
    const [brews, hardness, last] = host.querySelectorAll('.pair');
    const [label, value] = brews.children;

    expect(label.className).toBe('label');
    expect(getComputedStyle(value).fontSize).toBe('28px');
    expect(getComputedStyle(label).fontSize).toBe('13px');
    expect(value.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      label.getBoundingClientRect().top + 0.5,
    );
    expect(getComputedStyle(brews).borderInlineStartWidth).toBe('0px');
    for (const pair of [hardness, last]) {
      expect(getComputedStyle(pair).borderInlineStartWidth).toBe('1px');
    }
    // The light ink of the head.
    expect(getComputedStyle(value).color).toBe('rgb(255, 255, 255)');
    host.remove();
  });

  it('sets the unit small behind its number and says it in words', async () => {
    const host = await show(390);
    const value = host.querySelectorAll('.value')[1];
    const unit = value.querySelector('small');

    expect(unit.textContent).toBe('\u00a0°dH');
    expect(getComputedStyle(unit).fontSize).toBe('13px');
    expect(value.querySelector('[aria-hidden="true"]').textContent).toBe(
      '8,5\u00a0°dH',
    );
    expect(value.querySelector('.visually-hidden').textContent).toBe(
      '8,5 Grad deutscher Härte',
    );
    host.remove();
  });

  for (const width of [390, 320]) {
    it(`keeps three values in a row at ${width}px, none over the edge`, async () => {
      const host = await show(width);
      const values = boxes(host, '.pair');
      const [row] = boxes(host, 'app-value-row');

      expect(new Set(values.map(({ top }) => top)).size).toBe(1);
      expect(values[2].right).toBeLessThanOrEqual(row.right + 0.5);
      for (const part of host.querySelectorAll('.label, .value')) {
        expect(part.scrollWidth)
          .withContext(part.textContent)
          .toBeLessThanOrEqual(part.clientWidth);
      }
      host.remove();
    });
  }

  it('puts the labels right below the numbers at 320, also beside a date', async () => {
    const host = await show(320, [
      { label: 'Brühungen', value: '187' },
      { label: 'Zuletzt', value: 'Heute', date: true },
    ]);
    const [number] = boxes(host, '.value');
    const [label] = boxes(host, '.label');

    expect(label.top - number.top).toBeCloseTo(1.15 * 23, 0);
    host.remove();
  });

  /** The right edge of each text, and where the room for it ends. */
  const textEdges = (host: HTMLElement) => {
    const [row] = boxes(host, 'app-value-row');
    const pairs = boxes(host, '.pair');
    return [...host.querySelectorAll('.label, .value')].map((part) => {
      const range = document.createRange();
      range.selectNodeContents(part.querySelector('[aria-hidden]') ?? part);
      const { top, right } = range.getBoundingClientRect();
      const column = part.closest('.pair').getBoundingClientRect();
      const next = pairs.find(
        (pair) => pair.left > column.left + 1 && pair.top < top + 1,
      );
      return { text: part.textContent, right, end: next?.left ?? row.right };
    });
  };
  const sideBySide = (host: HTMLElement) =>
    new Set(boxes(host, '.pair').map(({ top }) => top)).size === 1;

  const WATER: readonly ValuePair[] = [
    { label: 'Gesamthärte', value: '8,5', unit: '°dH' },
    { label: 'Karbonathärte', value: '5', unit: '°dH' },
    { label: 'Gelöste Stoffe', value: '150', unit: 'ppm' },
  ];
  const MILL: readonly ValuePair[] = [
    { label: 'Brühungen', value: '187' },
    { label: 'Letzter Mahlgrad', value: '14,5' },
    { label: 'Zuletzt verwendet', value: '26.02.2026', date: true },
  ];
  for (const [width, percent] of [
    [320, 115],
    [360, 130],
    [360, 150],
    [390, 150],
    [390, 180],
  ]) {
    it(`lets no text run into the next or over the edge at ${width}px and ${percent} %`, async () => {
      document.documentElement.style.fontSize = `${percent}%`;
      for (const values of [WATER, MILL]) {
        const host = await show(width, values);
        for (const { text, right, end } of textEdges(host)) {
          expect(right)
            .withContext(text)
            .toBeLessThanOrEqual(end + 0.5);
        }
        host.remove();
        TestBed.resetTestingModule();
      }
    });
  }

  it('goes back into a row once there is room, and asks again for other values', async () => {
    const wide = WATER.map((pair) => ({
      ...pair,
      label: pair.label.repeat(2),
    }));
    const host = await show(390, wide);
    expect(sideBySide(host)).toBeFalse();

    fixture.componentInstance.width.set(780);
    fixture.detectChanges();
    await nextFrames();
    expect(sideBySide(host)).toBeTrue();

    fixture.componentInstance.width.set(390);
    fixture.detectChanges();
    await nextFrames();
    expect(sideBySide(host)).toBeFalse();

    fixture.componentInstance.values.set(WATER);
    await fixture.whenStable();
    expect(sideBySide(host)).toBeTrue();
    host.remove();
  });

  it('asks again in another language, whose labels are longer', async () => {
    const host = await show(390, [
      { label: 'GH', value: '8,5' },
      { label: 'KH', value: '5' },
      { label: 'TDS', value: '150' },
    ]);
    expect(sideBySide(host)).toBeTrue();

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('fi', {
      GH: 'Kokonaiskovuusarvo',
      KH: 'Karbonaattikovuusarvo',
      TDS: 'Kokonaissuolapitoisuus',
    });
    translate.use('fi');
    await fixture.whenStable();
    await nextFrames();
    expect(sideBySide(host)).toBeFalse();
    host.remove();
  });

  it('puts one below the other at large text, the value behind its label', async () => {
    document.documentElement.style.fontSize = '200%';
    const host = await show(390);
    const values = boxes(host, '.pair');

    expect(new Set(values.map(({ left }) => left)).size).toBe(1);
    expect(values[1].top).toBeGreaterThanOrEqual(values[0].bottom);
    expect(boxes(host, '.value')[0].left).toBeGreaterThan(
      boxes(host, '.label')[0].right,
    );
    expect(
      getComputedStyle(host.querySelectorAll('.pair')[1])
        .borderInlineStartWidth,
    ).toBe('0px');
    host.remove();
  });

  const noted: readonly ValuePair[] = [
    { label: 'GH', value: '187' },
    {
      label: 'KH',
      value: '14,5',
      note: { shown: '900 rpm', said: '900 revolutions per minute' },
    },
  ];

  it('sets a note below the label of its value', async () => {
    const host = await show(390, noted);
    const note = () => host.querySelector('.note');
    expect(note().querySelector('.visually-hidden').textContent).toBe(
      '900 revolutions per minute',
    );
    expect(boxes(host, '.note')[0].top).toBeGreaterThanOrEqual(
      boxes(host, '.label')[1].bottom,
    );
    expect(boxes(host, '.value')[0].top).toBe(boxes(host, '.value')[1].top);
    // The line between the two is as high with the note as without one.
    expect(boxes(host, '.pair')[0].height).toBe(boxes(host, '.pair')[1].height);
    host.remove();
  });

  it('sets a note behind or below its value at large text', async () => {
    document.documentElement.style.fontSize = '200%';
    const host = await show(390, noted);
    const [, value] = boxes(host, '.value');
    const [below] = boxes(host, '.note');
    expect(
      below.top >= value.bottom - 1 || below.left >= value.right - 1,
    ).toBeTrue();
    host.remove();
  });
});
