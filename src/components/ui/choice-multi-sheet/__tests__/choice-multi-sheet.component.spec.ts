import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { ChoiceMultiSheetComponent } from '../choice-multi-sheet.component';

describe('ChoiceMultiSheetComponent', () => {
  let fixture: ComponentFixture<ChoiceMultiSheetComponent>;
  let dismissed: { data: unknown; role: string | undefined }[];

  const host = () => fixture.nativeElement as HTMLElement;
  const checkboxes = () => [
    ...host().querySelectorAll<HTMLIonCheckboxElement>('ion-checkbox'),
  ];
  const labels = () =>
    checkboxes().map((box) =>
      [...box.querySelectorAll('span')]
        .map((span) => span.textContent?.trim())
        .join(' '),
    );

  function create(options: string[]): void {
    fixture?.nativeElement.closest('ion-modal')?.remove();
    fixture = TestBed.createComponent(ChoiceMultiSheetComponent);
    fixture.componentRef.setInput('title', 'Accessories');
    fixture.componentRef.setInput('doneLabel', 'Done');
    fixture.componentRef.setInput('addLabel', 'New accessory');
    fixture.componentRef.setInput('searchLabel', 'Search');
    fixture.componentRef.setInput('searchName', 'Search accessories');
    fixture.componentRef.setInput('none', (query: string) => `None: ${query}`);
    fixture.componentRef.setInput('sections', [
      {
        title: (count: number) => `Chosen · ${count}`,
        options: [{ value: options[0], label: options[0], count: 40 }],
      },
      {
        title: 'All',
        options: options
          .slice(1)
          .map((name) => ({ value: name, label: name, count: undefined })),
      },
    ]);
    fixture.componentRef.setInput('chosen', [options[0]]);
    const modal = document.createElement('ion-modal');
    modal.dismiss = (data?: unknown, role?: string) => {
      dismissed.push({ data, role });
      return Promise.resolve(true);
    };
    modal.append(host());
    document.body.append(modal);
    fixture.detectChanges();
  }

  beforeEach(() => {
    runFramesAtOnce();
    dismissed = [];
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
  });

  afterEach(() => host().closest('ion-modal')?.remove());

  it('shows each section with its options and checks the chosen ones', () => {
    create(['Basket', 'Leveler']);

    expect(
      [...host().querySelectorAll('h2')].map((h) => h.textContent?.trim()),
    ).toEqual(['Chosen · 1', 'All']);
    expect(labels()).toEqual(['Basket 40', 'Leveler']);
    expect(checkboxes().map((box) => box.checked)).toEqual([true, false]);
  });

  it('closes with all chosen values on "Done", nothing on close', async () => {
    create(['Basket', 'Leveler']);
    checkboxes()[1].dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: true } }),
    );
    checkboxes()[0].dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: false } }),
    );
    fixture.detectChanges();

    const done = host().querySelector<HTMLElement>('app-sheet-keys button');
    done?.click();
    await fixture.whenStable();
    host().querySelector<HTMLElement>('app-sheet-head .close')?.click();
    await fixture.whenStable();

    expect(dismissed).toEqual([
      { data: { chosen: ['Leveler'] }, role: 'choose' },
      { data: undefined, role: 'cancel' },
    ]);
  });

  it('adds a new value as chosen', async () => {
    create(['Basket']);
    host().querySelector<HTMLElement>('.new')?.click();
    fixture.detectChanges();
    host()
      .querySelector('ion-input')
      ?.dispatchEvent(
        new CustomEvent('ionInput', { detail: { value: ' WDT ' } }),
      );
    host()
      .querySelector<HTMLElement>('ion-item ion-button[aria-label="ADD"]')
      ?.click();
    fixture.detectChanges();

    expect(labels()).toContain('WDT');
    host().querySelector<HTMLElement>('app-sheet-keys button')?.click();
    await fixture.whenStable();

    expect(dismissed[0].data).toEqual({ chosen: ['Basket', 'WDT'] });
  });

  it('offers no new value without a word for it, and no heading for a section without a title', () => {
    create(['Basket', 'Leveler']);
    fixture.componentRef.setInput('addLabel', '');
    fixture.componentRef.setInput('sections', [
      { title: '', options: [{ value: 'Basket', label: 'Basket' }] },
    ]);
    fixture.detectChanges();

    expect(host().querySelector('.new')).toBeNull();
    expect(host().querySelector('h2')).toBeNull();
    expect(labels()).toEqual(['Basket']);
  });

  it('takes a typed new value along on "Done" without its add button', async () => {
    create(['Basket', 'Leveler']);
    const type = (value: string) => {
      host().querySelector<HTMLElement>('.new')?.click();
      fixture.detectChanges();
      host()
        .querySelector('ion-input')
        ?.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
    };

    type(' WDT ');
    host().querySelector<HTMLElement>('app-sheet-keys button')?.click();
    await fixture.whenStable();
    create(['Basket', 'Leveler']);
    type(' leveler ');
    host().querySelector<HTMLElement>('app-sheet-keys button')?.click();
    await fixture.whenStable();
    create(['Basket', 'Leveler']);
    type('   ');
    host().querySelector<HTMLElement>('app-sheet-keys button')?.click();
    await fixture.whenStable();

    expect(dismissed.map(({ data }) => data)).toEqual([
      { chosen: ['Basket', 'WDT'] },
      { chosen: ['Basket', 'Leveler'] },
      { chosen: ['Basket'] },
    ]);
  });

  it('offers a search from nine values that keeps the matching ones', () => {
    create(['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8']);
    expect(host().querySelector('ion-searchbar')).toBeNull();

    create(['Basket', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'b8', 'Leveler']);
    host()
      .querySelector('ion-searchbar')
      ?.dispatchEvent(
        new CustomEvent('ionInput', { detail: { value: 'lev' } }),
      );
    fixture.detectChanges();

    expect(host().querySelector('ion-searchbar')).not.toBeNull();
    expect(labels()).toEqual(['Leveler']);
  });

  it('names the search for a screen reader after what it searches', async () => {
    create(['Basket', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'b8', 'Leveler']);
    // Ionic does not load here: the field it renders into the searchbar.
    const field = document.createElement('input');
    field.className = 'searchbar-input';
    host().querySelector('ion-searchbar')?.append(field);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(field.getAttribute('aria-label')).toBe('Search accessories');
  });

  it('says so when the search finds nothing', () => {
    create(['Basket', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'b8', 'Leveler']);
    expect(host().querySelector('.none')).toBeNull();

    host()
      .querySelector('ion-searchbar')
      ?.dispatchEvent(
        new CustomEvent('ionInput', { detail: { value: ' xyz ' } }),
      );
    fixture.detectChanges();

    expect(host().querySelector('.none')?.textContent?.trim()).toBe(
      'None: xyz',
    );
  });

  it('counts the chosen values in the head of their section as they change', () => {
    create(['Basket', 'Leveler']);
    checkboxes()[1].dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: true } }),
    );
    fixture.detectChanges();

    expect(host().querySelector('h2')?.textContent?.trim()).toBe('Chosen · 2');
  });

  it('names the field for a new value visibly', () => {
    create(['Basket']);
    host().querySelector<HTMLElement>('.new')?.click();
    fixture.detectChanges();
    const field = host().querySelector('ion-input') as HTMLElement & {
      label?: string;
      placeholder?: string;
    };

    expect(field.label).toBe('New accessory');
    expect(field.placeholder).toBe('NAME');
  });

  it('puts the focus into the field for a new value', async () => {
    create(['Basket']);
    host().querySelector<HTMLElement>('.new')?.click();
    fixture.detectChanges();
    // The field gets its native input by hand; with Ionic loaded by other
    // tests the modal around the sheet stays hidden, and so would the input.
    const native = document.createElement('input');
    document.body.append(native);
    const field = host().querySelector('ion-input') as HTMLElement & {
      getInputElement?: () => Promise<HTMLElement>;
    };
    field.getInputElement = () => Promise.resolve(native);

    // The field may first wait about a second to be shown.
    for (let frame = 0; frame < 180; frame++) {
      if (document.activeElement === native) {
        break;
      }
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }

    expect(document.activeElement).toBe(native);
    native.remove();
  });

  /** Waits up to about three seconds for `done`, a frame at a time. */
  async function frames(done: () => boolean): Promise<void> {
    for (let frame = 0; frame < 180 && !done(); frame++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  }

  function typeNew(value: string): void {
    host().querySelector<HTMLElement>('.new')?.click();
    fixture.detectChanges();
    host()
      .querySelector('ion-input')
      ?.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
  }

  it('names the add button apart from the row for a new value', () => {
    create(['Basket']);
    host().querySelector<HTMLElement>('.new')?.click();
    fixture.detectChanges();

    const button = host().querySelector('ion-item ion-button');
    expect(button?.getAttribute('aria-label')).toBe('ADD');
  });

  for (const how of ['the add button', 'Enter'] as const) {
    it(`keeps the focus on the row of a value added with ${how}`, async () => {
      create(['Basket', 'Leveler']);
      typeNew(' WDT ');
      if (how === 'Enter') {
        host()
          .querySelector('ion-input')
          ?.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }));
      } else {
        host().querySelector<HTMLElement>('ion-item ion-button')?.click();
      }
      fixture.detectChanges();
      // Ionic does not load here: the box gets its setFocus by hand.
      const box = checkboxes().find((each) =>
        each.textContent?.includes('WDT'),
      );
      expect(box).toBeDefined();
      const setFocus = jasmine.createSpy('setFocus').and.resolveTo();
      Object.assign(box, { setFocus });

      await frames(() => setFocus.calls.any());
      expect(setFocus).toHaveBeenCalled();
    });
  }

  it('keeps the focus on "New accessory" when no name was typed', async () => {
    create(['Basket']);
    typeNew('  ');
    host().querySelector<HTMLElement>('ion-item ion-button')?.click();
    fixture.detectChanges();
    const row = host().querySelector<HTMLElement>('.new');
    expect(row).not.toBeNull();
    const setFocus = jasmine.createSpy('setFocus').and.resolveTo();
    Object.assign(row, { setFocus });

    await frames(() => setFocus.calls.any());
    expect(setFocus).toHaveBeenCalled();
  });
});
