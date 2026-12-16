import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { CardValue, CardValuesComponent } from '../card-values.component';

@Component({
  imports: [CardValuesComponent],
  template: `<div [style.width.px]="width()">
    <app-card-values [values]="values()" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(326);
  public readonly values = signal<readonly CardValue[]>([
    { key: 'rating', label: 'Bewertung', shown: '4', star: true },
    { key: 'dose', label: 'Dosis', shown: '18 g' },
    { key: 'mill', label: 'Mühle', shown: 'Comandante', wide: true },
    { key: 'ratio', label: 'Verhältnis', shown: '1:16' },
    { key: 'time', label: 'Brühzeit', shown: '0:27' },
    { key: 'grind', label: 'Mahlgrad', shown: '12' },
  ]);
}

describe('CardValuesComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function host(): HTMLElement {
    return element().querySelector('app-card-values');
  }

  function cell(key: string): HTMLElement {
    return element().querySelector(`[data-key="${key}"]`);
  }

  /** Waits for the observer of the size and the render that follows it. */
  async function settle(): Promise<void> {
    for (let round = 0; round < 3; round++) {
      fixture.detectChanges();
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await fixture.whenStable();
    }
  }

  const TOKENS = {
    '--bq-space-1': '4px',
    '--bq-space-2': '8px',
    '--bq-space-3': '12px',
    '--bq-type-caption': '0.875rem',
    '--bq-type-body': '1rem',
    '--bq-leading-caption': '1.4',
    '--bq-leading-subhead': '1.3',
  };

  beforeEach(async () => {
    for (const [name, value] of Object.entries(TOKENS)) {
      document.documentElement.style.setProperty(name, value);
    }
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    await settle();
  });

  afterEach(() => {
    for (const name of Object.keys(TOKENS)) {
      document.documentElement.style.removeProperty(name);
    }
    document.documentElement.style.fontSize = '';
  });

  it('lists each value under its term, without a colon', () => {
    const list = element().querySelector('dl');
    const terms = [...list.querySelectorAll('dt')].map((dt) => dt.textContent);
    expect(terms).toEqual([
      'Bewertung',
      'Dosis',
      'Mühle',
      'Verhältnis',
      'Brühzeit',
      'Mahlgrad',
    ]);
    expect(cell('dose').querySelector('dd').textContent.trim()).toBe('18 g');
    expect(cell('rating').querySelector('ion-icon.star')).not.toBeNull();
  });

  it('sets a number 17/600 in tabular figures, its unit 14/400, a text 16/400 and the label 14/400', () => {
    const dose = cell('dose').querySelector('dd');
    expect(getComputedStyle(dose).fontSize).toBe('17px');
    expect(getComputedStyle(dose).fontWeight).toBe('600');
    expect(getComputedStyle(dose).fontVariantNumeric).toBe('tabular-nums');
    const unit = dose.querySelector('.unit');
    expect(unit.textContent).toBe('g');
    expect(getComputedStyle(unit).fontSize).toBe('14px');
    expect(getComputedStyle(unit).fontWeight).toBe('400');
    const mill = cell('mill').querySelector('dd');
    expect(getComputedStyle(mill).fontSize).toBe('16px');
    expect(getComputedStyle(mill).fontWeight).toBe('400');
    const label = cell('dose').querySelector('dt');
    expect(getComputedStyle(label).fontSize).toBe('14px');
    expect(getComputedStyle(label).hyphens).toBe('manual');
  });

  it('shows two columns on a phone, the grinder and a single leftover over the full width', () => {
    expect(host().getAttribute('data-columns')).toBe('2');
    const left = cell('rating').getBoundingClientRect();
    const right = cell('dose').getBoundingClientRect();
    expect(right.top).toBe(left.top);
    expect(right.left - left.right).toBe(12);
    expect(cell('mill').classList).toContain('full');
    // ratio, time, grind after the grinder: the grind is left over.
    expect(cell('grind').classList).toContain('full');
    expect(cell('time').classList).not.toContain('full');
    // Rows 10 apart.
    expect(cell('mill').getBoundingClientRect().top - left.bottom).toBeCloseTo(
      10,
      0,
    );
  });

  it('shows three columns from 520 px, two leftovers in columns one and two', async () => {
    fixture.componentInstance.width.set(560);
    await settle();
    expect(host().getAttribute('data-columns')).toBe('3');
    // ratio, time, grind fill a row of three; rating and dose stay apart.
    expect(cell('grind').classList).not.toContain('full');
    expect(cell('dose').classList).not.toContain('full');
    expect(cell('dose').getBoundingClientRect().right).toBeLessThan(
      cell('mill').getBoundingClientRect().right - 100,
    );
  });

  it('keeps two columns on a phone at 130 % text', async () => {
    document.documentElement.style.fontSize = '130%';
    fixture.componentInstance.width.set(347);
    await settle();
    expect(host().getAttribute('data-columns')).toBe('2');
  });

  it('lists the values one below the other at 200 % text', async () => {
    document.documentElement.style.fontSize = '200%';
    fixture.componentInstance.width.set(327);
    await settle();
    expect(host().getAttribute('data-columns')).toBe('1');
    const rating = cell('rating').getBoundingClientRect();
    const dose = cell('dose').getBoundingClientRect();
    expect(dose.top).toBeGreaterThanOrEqual(rating.bottom);
  });

  it('gives a value that does not fit its cell the full width', async () => {
    fixture.componentInstance.values.set([
      { key: 'dose', label: 'Dosis', shown: '18\u00a0g' },
      { key: 'ratio', label: 'Verhältnis', shown: '1:16' },
      {
        key: 'vessel',
        label: 'Gefäß',
        shown: 'Ein sehr langer Name eines Gefäßes aus Glas',
      },
    ]);
    await settle();
    expect(cell('vessel').classList).toContain('full');
    const vessel = cell('vessel').querySelector('dd');
    expect(vessel.scrollWidth).toBeLessThanOrEqual(vessel.clientWidth);
    // The two short values share a row, not cut off.
    expect(cell('dose').classList).not.toContain('full');
    expect(cell('ratio').classList).not.toContain('full');
  });

  it('measures anew when the width changes', async () => {
    fixture.componentInstance.values.set([
      { key: 'dose', label: 'Dosis', shown: '18\u00a0g' },
      { key: 'origin', label: 'Herkunft', shown: 'Kiambu, Kenia, Ruiru' },
    ]);
    fixture.componentInstance.width.set(200);
    await settle();
    expect(cell('origin').classList).toContain('full');
    fixture.componentInstance.width.set(600);
    await settle();
    expect(cell('origin').classList).not.toContain('full');
  });
});
