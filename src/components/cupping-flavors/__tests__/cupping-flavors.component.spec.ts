import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { IFlavor } from '../../../interfaces/flavor/iFlavor';
import { CuppingFlavorsComponent } from '../cupping-flavors.component';

describe('CuppingFlavorsComponent', () => {
  let fixture: ComponentFixture<CuppingFlavorsComponent>;
  let changes: IFlavor[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    TestBed.inject(TranslateService).setTranslation('en', {
      CUPPING_1: 'Fruit',
      CUPPING_3: 'Lemon & lemonade',
      CUPPING_4: 'Lime',
    });
    TestBed.inject(TranslateService).use('en');
  });

  function open(flavor: IFlavor): void {
    fixture = TestBed.createComponent(CuppingFlavorsComponent);
    fixture.componentRef.setInput('flavor', flavor);
    changes = [];
    fixture.componentInstance.flavorChange.subscribe((change) =>
      changes.push(change),
    );
    fixture.detectChanges();
  }

  const element = () => fixture.nativeElement as HTMLElement;
  const checkboxes = () =>
    fixture.debugElement.queryAll(By.css('ion-checkbox'));
  const checkbox = (label: string) =>
    checkboxes().find(
      (each) =>
        (each.nativeElement as HTMLElement).textContent.trim() === label,
    );
  const chips = () =>
    Array.from(element().querySelectorAll('ion-chip'), (chip) =>
      chip.textContent.trim(),
    );
  const customInput = () => fixture.debugElement.query(By.css('ion-input'));
  const shownLabels = () =>
    checkboxes().map((each) =>
      (each.nativeElement as HTMLElement).textContent.trim(),
    );

  it('shows the whole aroma wheel with the own aromas', () => {
    const flavor: IFlavor = {
      predefined_flavors: { 3: true },
      custom_flavors: ['Cherry', 'Plum'],
    };
    open(flavor);
    expect(shownLabels().length).toBeGreaterThan(100);
    expect(shownLabels().slice(0, 4)).toEqual([
      'Fruit',
      'CUPPING_2',
      'Lemon & lemonade',
      'Lime',
    ]);
    expect(chips()).toEqual(['Cherry', 'Plum']);
  });

  it('hands on ticked and unticked aromas without changing the input', () => {
    const flavor: IFlavor = {
      predefined_flavors: { 3: true },
      custom_flavors: [],
    };
    open(flavor);
    checkbox('Lime').triggerEventHandler('ngModelChange', true);
    checkbox('Lemon & lemonade').triggerEventHandler('ngModelChange', false);

    expect(changes).toEqual([
      { predefined_flavors: { 3: true, 4: true }, custom_flavors: [] },
      { predefined_flavors: { 4: true }, custom_flavors: [] },
    ]);
    expect(flavor.predefined_flavors).toEqual({ 3: true });
  });

  it('adds a typed own aroma on Enter and removes one on its chip', () => {
    const flavor: IFlavor = {
      predefined_flavors: {},
      custom_flavors: ['Cherry'],
    };
    open(flavor);
    customInput().triggerEventHandler('ngModelChange', 'Plum');
    // A typed aroma counts before it is added.
    expect(changes.pop()).toEqual({
      predefined_flavors: {},
      custom_flavors: ['Cherry', 'Plum'],
    });
    customInput().triggerEventHandler('keyup.enter', {});
    fixture.detectChanges();
    expect(chips()).toEqual(['Cherry', 'Plum']);
    expect(changes.pop()).toEqual({
      predefined_flavors: {},
      custom_flavors: ['Cherry', 'Plum'],
    });

    // Enter without text adds nothing.
    customInput().triggerEventHandler('keyup.enter', {});
    expect(changes).toEqual([]);

    fixture.debugElement.query(By.css('ion-chip')).triggerEventHandler('click');
    fixture.detectChanges();
    expect(chips()).toEqual(['Plum']);
    expect(changes.pop()).toEqual({
      predefined_flavors: {},
      custom_flavors: ['Plum'],
    });
    expect(flavor.custom_flavors).toEqual(['Cherry']);
  });

  it('shows only the aromas found by the search, and all again when cleared', () => {
    open({ predefined_flavors: {}, custom_flavors: [] });
    const searchbar = fixture.debugElement.query(By.css('ion-searchbar'));
    searchbar.triggerEventHandler('ngModelChange', 'lim');
    fixture.detectChanges();
    expect(shownLabels()).toEqual(['Fruit', 'CUPPING_2', 'Lime']);

    searchbar.triggerEventHandler('ionClear', {});
    fixture.detectChanges();
    expect(shownLabels().length).toBeGreaterThan(100);

    searchbar.triggerEventHandler('ngModelChange', 'lim');
    searchbar.triggerEventHandler('ngModelChange', null);
    fixture.detectChanges();
    expect(shownLabels().length).toBeGreaterThan(100);
    expect(changes).toEqual([]);
  });
});
