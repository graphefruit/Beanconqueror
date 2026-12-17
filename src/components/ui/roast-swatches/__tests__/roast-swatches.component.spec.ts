import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { accessibleName } from '../../../../test-utils/accessible-name';
import { RoastSwatchesComponent } from '../roast-swatches.component';

describe('RoastSwatchesComponent', () => {
  let fixture: ComponentFixture<RoastSwatchesComponent>;
  let chosen: number[];

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function fields(): HTMLButtonElement[] {
    return [...element().querySelectorAll<HTMLButtonElement>('[role="radio"]')];
  }

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    chosen = [];
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    TestBed.inject(TranslateService).setTranslation('en', {
      BEAN_DATA_ROAST_NAME: 'Roast degree',
      BEAN_ROAST_RANGE_LIGHT: 'light',
      BEAN_ROAST_RANGE_DARK: 'dark',
      BEAN_ROAST_RANGE_HALF_KEPT: 'Stays until you choose a field',
      BEAN_ROAST_RANGE_STORED_AT: '{{stage}} of {{max}}, stored is {{value}}',
      A11Y: { RANGE_VALUE_OF_MAX: '{{value}} of {{max}}', CELL_EMPTY: 'empty' },
    });
    TestBed.inject(TranslateService).use('en');
    fixture = TestBed.createComponent(RoastSwatchesComponent);
    fixture.componentRef.setInput('label', 'BEAN_DATA_ROAST_NAME');
    fixture.componentInstance.value.subscribe((value) => chosen.push(value));
    document.body.append(element());
    await render();
  });

  afterEach(() => element().remove());

  it('is a radio group of five fields named by the label alone, the value shown beside it', () => {
    const group = element().querySelector('[role="radiogroup"]');
    const name = document.getElementById(group.getAttribute('aria-labelledby'));

    expect(
      element()
        .querySelector('.head')
        ?.textContent?.replace(/\s+/g, ' ')
        .trim(),
    ).toBe('Roast degree · –empty');
    expect(accessibleName(name)).toBe('Roast degree');
    expect(fields().map((field) => field.getAttribute('aria-label'))).toEqual([
      '1 of 5',
      '2 of 5',
      '3 of 5',
      '4 of 5',
      '5 of 5',
    ]);
    expect(fields().map((field) => field.tabIndex)).toEqual([
      0, -1, -1, -1, -1,
    ]);
    expect(element().querySelector('.ends')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(element().querySelector('.ends')?.textContent).toBe('lightdark');
  });

  it('chooses a field with a tap: a tick, and Tab reaches it', async () => {
    fields()[2].click();
    fixture.componentRef.setInput('valueText', '3');
    await render();

    expect(chosen).toEqual([3]);
    expect(fields()[2].getAttribute('aria-checked')).toBe('true');
    expect(fields()[2].querySelector('svg')).not.toBeNull();
    expect(fields().map((field) => field.tabIndex)).toEqual([
      -1, -1, 0, -1, -1,
    ]);
    expect(element().querySelector('.head')?.textContent).toContain('3 of 5');
  });

  it('keeps a stored half degree as a mark until a field is chosen', async () => {
    fixture.componentInstance.value.set(2.5);
    fixture.componentRef.setInput('valueText', '2,5');
    await render();
    const group = element().querySelector('[role="radiogroup"]');

    expect(
      fields().every((field) => field.getAttribute('aria-checked') === 'false'),
    ).toBeTrue();
    expect(element().querySelector('.head')?.textContent).toContain('2,5 of 5');
    expect(fields()[1].querySelector('.mark')).not.toBeNull();
    expect(fields().map((field) => field.getAttribute('aria-label'))).toEqual([
      '1 of 5',
      '2 of 5, stored is 2,5',
      '3 of 5, stored is 2,5',
      '4 of 5',
      '5 of 5',
    ]);
    expect(
      document.getElementById(group.getAttribute('aria-describedby'))
        ?.textContent,
    ).toBe('Stays until you choose a field');
    expect(fields()[1].tabIndex).toBe(0);

    fields()[1].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    );
    await render();
    expect(chosen.at(-1)).toBe(3);
    expect(element().querySelector('.mark')).toBeNull();
    expect(element().querySelector('.kept')).toBeNull();
    expect(group.getAttribute('aria-describedby')).toBeNull();
    expect(document.activeElement).toBe(fields()[2]);
  });

  it('marks a stored half degree below the first field before it', async () => {
    fixture.componentInstance.value.set(0.5);
    fixture.componentRef.setInput('valueText', '0,5');
    await render();

    expect(fields()[0].querySelector('.mark.before')).not.toBeNull();
    expect(fields()[0].getAttribute('aria-label')).toBe(
      '1 of 5, stored is 0,5',
    );
    expect(fields()[0].tabIndex).toBe(0);
  });

  it('leaves other keys to the page', async () => {
    fields()[0].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }),
    );
    await render();

    expect(chosen).toEqual([]);
  });
});
