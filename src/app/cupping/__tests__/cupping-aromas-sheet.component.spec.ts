import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { CuppingAromasSheetComponent } from '../cupping-aromas-sheet/cupping-aromas-sheet.component';

describe('CuppingAromasSheetComponent', () => {
  it('lists the aromas under the main groups of the wheel', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(CuppingAromasSheetComponent);
    fixture.componentRef.setInput('title', 'Aromen');
    fixture.componentRef.setInput('groups', [
      {
        key: '1',
        title: 'Fruchtnoten',
        items: [{ key: 'p4', label: 'Limette', color: '#A0D165' }],
      },
      {
        key: 'own',
        title: 'Individuelle Aromen',
        items: [{ key: 'c0', label: 'Malz' }],
      },
    ]);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('h1').textContent.trim()).toBe('Aromen');
    expect(
      [...element.querySelectorAll('h2')].map((head) => head.textContent),
    ).toEqual(['Fruchtnoten', 'Individuelle Aromen']);
    expect(element.querySelectorAll('app-flavor-list').length).toBe(2);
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
      groups: [],
    });
  });
});
