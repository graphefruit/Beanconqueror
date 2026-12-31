import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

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
