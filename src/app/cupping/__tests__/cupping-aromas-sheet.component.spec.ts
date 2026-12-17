import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { CuppingAromasSheetComponent } from '../cupping-aromas-sheet/cupping-aromas-sheet.component';

describe('CuppingAromasSheetComponent', () => {
  it('lists every aroma under its title', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(CuppingAromasSheetComponent);
    fixture.componentRef.setInput('title', 'Aromen');
    fixture.componentRef.setInput('items', [
      { key: 'p4', label: 'Limette', color: '#A0D165' },
      { key: 'c0', label: 'Malz' },
    ]);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('h1').textContent.trim()).toBe('Aromen');
    expect(element.querySelector('app-flavor-list').textContent).toContain(
      'Malz',
    );
  });

  it('opens as a sheet with the title and the aromas', async () => {
    const create = jasmine.createSpy('create').and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({}),
    });
    await CuppingAromasSheetComponent.open(
      { create } as unknown as ModalController,
      false,
      'Aromen',
      [],
    );
    expect(create.calls.mostRecent().args[0].componentProps).toEqual({
      title: 'Aromen',
      items: [],
    });
  });
});
