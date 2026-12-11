import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TranslateModule } from '@ngx-translate/core';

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
    fixture.componentRef.setInput('sections', [
      {
        title: 'Chosen · 1',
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
    dismissed = [];
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()] });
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

    const done = host().querySelector<HTMLElement>('.done');
    done?.click();
    await fixture.whenStable();
    host().querySelector<HTMLElement>('.close')?.click();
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
      .querySelector<HTMLElement>(
        'ion-item ion-button[aria-label="New accessory"]',
      )
      ?.click();
    fixture.detectChanges();

    expect(labels()).toContain('WDT');
    host().querySelector<HTMLElement>('.done')?.click();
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
});
