import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { CuppingAromasSheetComponent } from '../cupping-aromas-sheet.component';

describe('CuppingAromasSheetComponent', () => {
  let modal: HTMLElement & { dismiss: jasmine.Spy };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    TestBed.overrideComponent(CuppingAromasSheetComponent, {
      set: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    modal = Object.assign(document.createElement('ion-modal'), {
      dismiss: jasmine.createSpy('dismiss').and.resolveTo(true),
    });
    document.body.append(modal);
  });

  afterEach(() => modal.remove());

  it('lists the aromas under their main groups and closes its sheet from the head', async () => {
    const fixture = TestBed.createComponent(CuppingAromasSheetComponent);
    const element = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('title', 'Aromas');
    fixture.componentRef.setInput('groups', [
      { key: 'fruity', title: 'Fruity', items: [{ key: 'a', label: 'Lemon' }] },
      { key: 'sweet', title: 'Sweet', items: [{ key: 'b', label: 'Honey' }] },
    ]);
    modal.append(element);
    await fixture.whenStable();

    expect(
      [...element.querySelectorAll('h2')].map((head) => head.textContent),
    ).toEqual(['Fruity', 'Sweet']);
    expect(element.textContent).toContain('Lemon');
    expect(element.textContent).toContain('Honey');

    element.querySelector<HTMLElement>('app-sheet-head button')?.click();

    expect(modal.dismiss).toHaveBeenCalledTimes(1);
  });
});
