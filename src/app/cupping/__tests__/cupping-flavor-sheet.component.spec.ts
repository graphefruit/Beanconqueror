import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { refreshTextScale } from '../../../classes/angular/text-scale';
import { IFlavor } from '../../../interfaces/flavor/iFlavor';
import { Announcer } from '../../../services/a11y/announcer.service';
import { CuppingFlavorSheetComponent } from '../cupping-flavor-sheet/cupping-flavor-sheet.component';

describe('CuppingFlavorSheetComponent', () => {
  let fixture: ComponentFixture<CuppingFlavorSheetComponent>;
  let changes: IFlavor[];

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function row(name: string): HTMLElement {
    return [...element().querySelectorAll<HTMLElement>('.row')].find(
      (each) =>
        each.querySelector('.label').firstChild.textContent.trim() === name,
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
      providers: [
        provideTranslateService(),
        // No live region of the page: its timers would outlive the test.
        { provide: Announcer, useValue: { announce: () => undefined } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      CUPPING_1: 'Fruchtnoten',
      CUPPING_2: 'Zitrusfrüchte',
      CUPPING_4: 'Limette',
      A11Y: { SEARCH_FLAVORS: 'Aromen durchsuchen' },
      CUPPING: {
        UNKNOWN_AROMA: 'Unbekanntes Aroma {{number}}',
        REMOVED: '{{name}} entfernt',
      },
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

  it('says in the search field what it searches, in the app language', () => {
    const search = element().querySelector<
      HTMLElement & { placeholder: string }
    >('ion-searchbar');
    expect(search.placeholder).toBe('Aromen durchsuchen');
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

  it('lets a name wrap after its slashes, not inside a word', async () => {
    fixture.componentRef.setInput('flavor', {
      predefined_flavors: {},
      custom_flavors: ['Apfel/Birne Johannisbeere'],
    });
    await settle();
    // The boxes of the name, a break opportunity between them shown as "|".
    const name = [...element().querySelector('ion-chip .name').childNodes]
      .filter((node) => node.nodeType !== Node.COMMENT_NODE)
      .map((node) => (node.nodeName === 'WBR' ? '|' : node.textContent))
      .join('');
    expect(name).toBe('Apfel/|Birne Johannisbeere');
    expect(element().querySelectorAll('ion-chip .bq-word').length).toBe(3);
    expect(element().querySelector('ion-chip').textContent).toContain(
      'Apfel/Birne Johannisbeere',
    );
  });

  it('shows only the ticked count beside the arrow at large text', async () => {
    document.documentElement.style.fontSize = '200%';
    refreshTextScale(document);
    try {
      await settle();
      expect(
        row('Fruchtnoten').querySelector('.expand').textContent.trim(),
      ).toBe('1');
    } finally {
      document.documentElement.style.fontSize = '';
      refreshTextScale(document);
    }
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

  it('shows the aromas found by a search flat, each with the groups above it', async () => {
    (
      fixture.componentInstance as unknown as {
        search: { set(text: string): void };
      }
    ).search.set('lim');
    await settle();
    const lime = row('Limette');
    expect(lime.querySelector('.path').textContent).toBe(
      'Fruchtnoten › Zitrusfrüchte',
    );
    expect(element().querySelectorAll('.expand').length).toBe(0);
  });

  it('offers a search without a hit as an own aroma', async () => {
    (
      fixture.componentInstance as unknown as {
        search: { set(text: string): void };
      }
    ).search.set('Tonka');
    await settle();
    element().querySelector<HTMLElement>('.add-typed').click();
    await settle();
    expect(changes.at(-1).custom_flavors).toEqual(['Malz', 'Tonka']);
  });

  it('shows an aroma the wheel does not know with the own ones and removes it', async () => {
    fixture.componentRef.setInput('flavor', {
      predefined_flavors: { '9999': true },
      custom_flavors: [],
    });
    await settle();
    const chip = element().querySelector<HTMLElement>('ion-chip');
    expect(chip.textContent).toContain('Unbekanntes Aroma 9999');
    chip.click();
    await settle();
    expect(changes.at(-1).predefined_flavors).toEqual({});
  });

  it('says what it removed and brings it back', async () => {
    element().querySelector<HTMLElement>('ion-chip').click();
    await settle();
    expect(element().querySelector('.undo').textContent).toContain(
      'Malz entfernt',
    );
    element().querySelector<HTMLElement>('.undo button').click();
    await settle();
    expect(changes.at(-1).custom_flavors).toEqual(['Malz']);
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

  it('keeps a typed own aroma however the sheet is closed', async () => {
    const field = element().querySelector<HTMLInputElement>('.own input');
    field.value = 'Honig';
    field.dispatchEvent(new Event('input'));
    await settle();
    fixture.destroy();
    expect(changes.at(-1).custom_flavors).toEqual(['Malz', 'Honig']);
  });
});
