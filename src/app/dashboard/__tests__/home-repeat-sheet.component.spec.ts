import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { HomeRepeatSheetComponent } from '../home-repeat-sheet/home-repeat-sheet.component';

const ROWS = [
  {
    key: 'a',
    name: 'V60 02',
    when: 'Today 08:14',
    bean: 'Guji',
    note: '',
    said: 'Repeat: V60 02, Today 08:14, Guji',
    icon: 'beanconqueror-preparation-v60',
  },
  {
    key: 'b',
    name: 'AeroPress',
    when: 'Yesterday 07:10',
    bean: 'Kiambu AA',
    note: 'Kiambu AA archived',
    said: 'Repeat: AeroPress, Yesterday 07:10, Kiambu AA, Kiambu AA archived',
    icon: 'beanconqueror-preparation-aeropress',
  },
];

describe('HomeRepeatSheetComponent', () => {
  it('lists every row and gives back the brew tapped', async () => {
    const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: { dismiss } },
      ],
    });
    const fixture = TestBed.createComponent(HomeRepeatSheetComponent);
    fixture.componentRef.setInput('title', 'Repeat');
    fixture.componentRef.setInput('rows', ROWS);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('h1')?.textContent).toBe('Repeat');
    const rows = element.querySelectorAll<HTMLElement>('[data-repeat]');
    expect(rows.length).toBe(2);
    expect(element.querySelector('[data-repeat="b"] .note')?.textContent).toBe(
      'Kiambu AA archived',
    );

    rows[1].click();

    expect(dismiss).toHaveBeenCalledOnceWith('b', 'chosen');
  });

  it('opens as a sheet and resolves the brew chosen, nothing when closed', async () => {
    const present = jasmine.createSpy('present').and.resolveTo();
    let answer: { data?: string; role?: string } = {
      data: 'a',
      role: 'chosen',
    };
    const create = jasmine.createSpy('create').and.callFake(() =>
      Promise.resolve({
        present,
        onWillDismiss: () => Promise.resolve(answer),
      }),
    );
    const modal = { create } as unknown as ModalController;

    expect(
      await HomeRepeatSheetComponent.pick(modal, false, 'Repeat', ROWS),
    ).toBe('a');
    expect(create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        component: HomeRepeatSheetComponent,
        componentProps: { title: 'Repeat', rows: ROWS },
      }),
    );

    answer = {};
    expect(
      await HomeRepeatSheetComponent.pick(modal, true, 'Repeat', ROWS),
    ).toBeUndefined();
  });

  it('closes from its head', async () => {
    const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: { dismiss } },
      ],
    });
    const fixture = TestBed.createComponent(HomeRepeatSheetComponent);
    fixture.componentRef.setInput('title', 'Repeat');
    fixture.componentRef.setInput('rows', ROWS);
    await fixture.whenStable();
    const host = document.createElement('ion-modal');
    const modalDismiss = jasmine.createSpy('modalDismiss').and.resolveTo(true);
    Object.assign(host, { dismiss: modalDismiss });
    host.appendChild(fixture.nativeElement as HTMLElement);
    document.body.appendChild(host);

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('app-sheet-head .close')
      ?.click();
    await fixture.whenStable();

    expect(modalDismiss).toHaveBeenCalled();
    host.remove();
  });
});
