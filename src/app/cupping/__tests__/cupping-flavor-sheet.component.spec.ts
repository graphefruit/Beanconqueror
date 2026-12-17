import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { IFlavor } from '../../../interfaces/flavor/iFlavor';
import { CuppingFlavorSheetComponent } from '../cupping-flavor-sheet/cupping-flavor-sheet.component';

describe('CuppingFlavorSheetComponent', () => {
  let fixture: ComponentFixture<CuppingFlavorSheetComponent>;
  let changes: IFlavor[];

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function row(name: string): HTMLElement {
    return [...element().querySelectorAll<HTMLElement>('.row')].find(
      (each) => each.querySelector('.label').textContent.trim() === name,
    );
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    changes = [];
    TestBed.configureTestingModule({
      imports: [CuppingFlavorSheetComponent],
      providers: [provideTranslateService()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      CUPPING_1: 'Fruchtnoten',
      CUPPING_2: 'Zitrusfrüchte',
      CUPPING_4: 'Limette',
    });
    translate.use('de');
    fixture = TestBed.createComponent(CuppingFlavorSheetComponent);
    fixture.componentRef.setInput('flavor', {
      predefined_flavors: { '4': true },
      custom_flavors: ['Malz'],
    });
    fixture.componentRef.setInput('flavorChange', (flavor: IFlavor) =>
      changes.push(flavor),
    );
    await settle();
  });

  it('shows the groups of the wheel closed, each with the colour of its aroma', () => {
    const fruit = row('Fruchtnoten');
    expect(fruit.classList).toContain('group');
    expect(fruit.style.getPropertyValue('--fc')).toBe('#EB85B5');
    expect(row('Limette')).toBeUndefined();
    const expand = fruit.querySelector('.expand');
    expect(expand.getAttribute('aria-expanded')).toBe('false');
    // One of the 51 aromas below is ticked.
    expect(expand.textContent.trim()).toBe('1/51');
  });

  it('opens a group and ticks an aroma at once for the page', async () => {
    row('Fruchtnoten').querySelector<HTMLElement>('.expand').click();
    await settle();
    row('Zitrusfrüchte').querySelector<HTMLElement>('.expand').click();
    await settle();
    const lime = row('Limette').querySelector('.tick');
    expect(lime.getAttribute('aria-checked')).toBe('true');
    (lime as HTMLElement).click();
    await settle();
    expect(changes.at(-1)).toEqual({
      predefined_flavors: {},
      custom_flavors: ['Malz'],
    });
  });

  it('shows the aromas found by a search with the groups above them', async () => {
    (
      fixture.componentInstance as unknown as {
        search: { set(text: string): void };
      }
    ).search.set('lim');
    await settle();
    expect(row('Limette')).toBeDefined();
    expect(row('Fruchtnoten')).toBeDefined();
    expect(element().querySelectorAll('.expand').length).toBe(0);
  });

  it('adds and removes an own aroma', async () => {
    const field = element().querySelector<HTMLInputElement>('.own input');
    field.value = ' Honig ';
    field.dispatchEvent(new Event('input'));
    element().querySelector<HTMLElement>('.own .add').click();
    await settle();
    expect(changes.at(-1).custom_flavors).toEqual(['Malz', 'Honig']);
    element().querySelector<HTMLElement>('ion-chip').click();
    await settle();
    expect(changes.at(-1).custom_flavors).toEqual(['Honig']);
  });

  it('keeps a typed own aroma when it is closed', async () => {
    const field = element().querySelector<HTMLInputElement>('.own input');
    field.value = 'Honig';
    field.dispatchEvent(new Event('input'));
    element().querySelector<HTMLElement>('app-sheet-head button').click();
    expect(changes.at(-1).custom_flavors).toEqual(['Malz', 'Honig']);
  });
});
