import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { accessibleName } from '../../../../test-utils/accessible-name';
import { MoreRowComponent } from '../more-row.component';

describe('MoreRowComponent', () => {
  let fixture: ComponentFixture<MoreRowComponent>;

  function button(): HTMLButtonElement {
    return (fixture.nativeElement as HTMLElement).querySelector('button');
  }

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    TestBed.inject(TranslateService).setTranslation('en', {
      MORE: 'More fields',
    });
    TestBed.inject(TranslateService).use('en');
    fixture = TestBed.createComponent(MoreRowComponent);
    fixture.componentRef.setInput('label', 'MORE');
    fixture.componentRef.setInput('count', 4);
    await render();
  });

  it('is a button that says what it folds, how many, and that it is closed', () => {
    expect(button().type).toBe('button');
    expect(accessibleName(button())).toBe('More fields 4');
    expect(button().textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'More fields · 4',
    );
    expect(button().getAttribute('aria-expanded')).toBe('false');
    expect(button().getAttribute('aria-controls')).toBeNull();
  });

  it('opens and closes with a tap, and turns its arrow', async () => {
    const arrow = () => button().querySelector('path')?.getAttribute('d');
    const closed = arrow();

    button().click();
    await render();
    expect(fixture.componentInstance.expanded()).toBeTrue();
    expect(button().getAttribute('aria-expanded')).toBe('true');
    expect(arrow()).not.toBe(closed);

    button().click();
    await render();
    expect(button().getAttribute('aria-expanded')).toBe('false');
    expect(arrow()).toBe(closed);
  });

  it('points to what it folds', async () => {
    fixture.componentRef.setInput('controls', 'more-fields');
    await render();

    expect(button().getAttribute('aria-controls')).toBe('more-fields');
  });

  it('names what the folded fields hold in place of the count, as one text that wraps', async () => {
    fixture.componentRef.setInput('summary', ['frozen 03.12.2026', 'Zip lock']);
    await render();

    const text = button().querySelector<HTMLElement>('.text');
    expect(text.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'More fields ·, frozen 03.12.2026, Zip lock',
    );
    expect(text.querySelector('app-pieces')).toBeNull();
    expect(accessibleName(button())).toBe(
      'More fields , frozen 03.12.2026, Zip lock',
    );
  });

  it('says a summary below the label with commas, its dots only to be seen', async () => {
    fixture.componentRef.setInput('summary', ['Nord', 'Filter']);
    fixture.componentRef.setInput('below', true);
    await render();

    const below = button().querySelector<HTMLElement>('.below');
    expect(below.textContent).toBe('Nord · Filter');
    expect(getComputedStyle(below).hyphens).toBe('auto');
    expect(accessibleName(button())).toBe('More fields , Nord, Filter');
  });

  it('shows all of a long summary, on as many lines as it takes', async () => {
    const host = fixture.nativeElement as HTMLElement;
    host.style.width = '180px';
    const summary = ['frozen 31.12.2025', 'thawed 03.01.2026', 'Zip lock bag'];
    fixture.componentRef.setInput('summary', summary);
    await render();

    const text = button().querySelector<HTMLElement>('.text');
    const range = document.createRange();
    range.selectNodeContents(text);
    const drawn = range.getBoundingClientRect();
    const line = parseFloat(getComputedStyle(text).fontSize);
    expect(drawn.height).toBeGreaterThan(line * 3);
    expect(drawn.bottom).toBeLessThanOrEqual(
      text.getBoundingClientRect().bottom + 1,
    );
    expect(drawn.bottom).toBeLessThanOrEqual(
      button().getBoundingClientRect().bottom,
    );
  });

  it('reads as a heading within the form, its count as text', () => {
    const host = fixture.nativeElement as HTMLElement;
    host.style.setProperty('--bq-type-form-head', '17px');
    host.style.setProperty('--bq-type-body', '16px');

    expect(getComputedStyle(button()).fontSize).toBe('17px');
    expect(getComputedStyle(button()).fontWeight).toBe('700');
    const count = getComputedStyle(button().querySelector('.count'));
    expect(count.fontSize).toBe('16px');
    expect(count.fontWeight).toBe('400');

    // Large text: the heading stops growing, what follows it stays smaller.
    host.style.setProperty('--bq-type-form-head', '26px');
    host.style.setProperty('--bq-type-body', '32px');
    expect(getComputedStyle(button().querySelector('.count')).fontSize).toBe(
      '24px',
    );
  });
});
