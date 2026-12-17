import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { StarRatingComponent } from '../star-rating.component';

describe('StarRatingComponent', () => {
  let fixture: ComponentFixture<StarRatingComponent>;
  let values: number[];

  const radios = () =>
    Array.from(
      (
        fixture.nativeElement as HTMLElement
      ).querySelectorAll<HTMLButtonElement>('[role="radio"]'),
    );

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideTranslateService()],
    });
    TestBed.inject(TranslateService).setTranslation('en', {
      A11Y: { RANGE_VALUE_OF_MAX: '{{value}} of {{max}}' },
    });
    TestBed.inject(TranslateService).use('en');
    fixture = TestBed.createComponent(StarRatingComponent);
    fixture.componentRef.setInput('label', 'Rating');
    fixture.componentRef.setInput('value', 3);
    values = [];
    fixture.componentInstance.value.subscribe((value) => values.push(value));
    document.body.append(fixture.nativeElement as HTMLElement);
    await render();
  });

  it('is a named group of five radios with the chosen one checked and the only Tab stop', () => {
    const group = (fixture.nativeElement as HTMLElement).querySelector(
      '[role="radiogroup"]',
    );
    expect(group?.getAttribute('aria-label')).toBe('Rating');
    expect(radios().map((radio) => radio.getAttribute('aria-label'))).toEqual([
      '1 of 5',
      '2 of 5',
      '3 of 5',
      '4 of 5',
      '5 of 5',
    ]);
    expect(radios().map((radio) => radio.getAttribute('aria-checked'))).toEqual(
      ['false', 'false', 'true', 'false', 'false'],
    );
    expect(radios().map((radio) => radio.tabIndex)).toEqual([
      -1, -1, 0, -1, -1,
    ]);
    expect(
      radios().filter((radio) => radio.classList.contains('on')).length,
    ).toBe(3);
  });

  /** A tap: a click with a pointer. */
  const tap = (radio: HTMLElement) =>
    radio.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));

  it('chooses a star with a tap and takes the chosen one back', async () => {
    tap(radios()[4]);
    await render();
    tap(radios()[4]);
    await render();

    expect(values).toEqual([5, 0]);
    expect(radios()[0].tabIndex).toBe(0);
  });

  it('keeps the chosen star on Enter or Space, which click without a pointer', async () => {
    radios()[2].click();
    await render();

    // Nothing changes: the rating stays 3.
    expect(values).toEqual([]);
    expect(radios()[2].getAttribute('aria-checked')).toBe('true');
  });

  it('moves with the arrow keys', async () => {
    radios()[2].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    );
    await render();

    expect(values).toEqual([4]);
  });
});
