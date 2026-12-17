import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { FlavorListComponent, ListedFlavor } from '../flavor-list.component';

const MANY: ListedFlavor[] = Array.from({ length: 30 }, (_, index) => ({
  key: `c${index}`,
  label: `Aroma ${index}`,
}));

describe('FlavorListComponent', () => {
  let fixture: ComponentFixture<FlavorListComponent>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  async function show(
    items: readonly ListedFlavor[],
    lines: number | null = null,
    all = false,
  ): Promise<void> {
    fixture = TestBed.createComponent(FlavorListComponent);
    element().style.width = '200px';
    fixture.componentRef.setInput('items', items);
    fixture.componentRef.setInput('lines', lines);
    fixture.componentRef.setInput('all', all);
    for (let render = 0; render < 40; render++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      CUPPING: {
        MORE_AROMAS: 'und {{count}} weitere',
        ALL_AROMAS: 'Alle {{count}} Aromen',
      },
    });
    translate.use('de');
  });

  it('sets a dot in the colour before an aroma of the wheel and "·" before an own one', async () => {
    await show([
      { key: 'p4', label: 'Limette', color: '#A0D165' },
      { key: 'p5', label: 'Grapefruit', color: '#F9F6A3' },
      { key: 'c0', label: 'Malz' },
    ]);
    const dotted = [...element().querySelectorAll<HTMLElement>('.dotted')];
    expect(dotted.map((item) => item.textContent)).toEqual([
      'Limette',
      'Grapefruit',
    ]);
    expect(dotted[0].style.getPropertyValue('--fc')).toBe('#A0D165');
    expect(element().textContent.replace(/\s+/g, ' ').trim()).toBe(
      'Limette · Grapefruit · Malz',
    );
  });

  it('shows every aroma without a number of lines', async () => {
    await show(MANY);
    expect(element().querySelector('.more')).toBeNull();
  });

  it('ends after the lines it may take with the number left and reads all of them', async () => {
    await show(MANY, 2, true);
    const text = element().querySelector<HTMLElement>('.text');
    const style = getComputedStyle(text);
    const line =
      parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2;
    expect(text.getBoundingClientRect().height).toBeLessThanOrEqual(
      2 * line + 1,
    );
    expect(element().querySelector('.more').textContent).toMatch(
      /^und \d+ weitere$/,
    );
    const opened = jasmine.createSpy('opened');
    fixture.componentInstance.allOpened.subscribe(opened);
    const all = element().querySelector<HTMLButtonElement>('.all');
    expect(all.textContent.trim()).toBe('Alle 30 Aromen');
    all.click();
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it('offers no button for a list that fits', async () => {
    await show(MANY.slice(0, 2), 2, true);
    expect(element().querySelector('.all')).toBeNull();
  });
});
