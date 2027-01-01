import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { IonModalToken, ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { GrinderNameSheetComponent } from '../grinder-name-sheet.component';

const OWN = 'BOOKOO MT80 0A1B2C3D';

describe('GrinderNameSheetComponent', () => {
  let dismiss: jasmine.Spy;
  let fixture: ComponentFixture<GrinderNameSheetComponent>;
  let element: HTMLElement;

  async function show(label: string): Promise<void> {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: IonModalToken, useValue: { dismiss } },
      ],
    });
    fixture = TestBed.createComponent(GrinderNameSheetComponent);
    fixture.componentRef.setInput('label', label);
    fixture.componentRef.setInput('ownName', OWN);
    element = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  }

  const field = () => element.querySelector('textarea');
  async function save(typed?: string): Promise<void> {
    if (typed !== undefined) {
      field().value = typed;
      field().dispatchEvent(new Event('input'));
      await fixture.whenStable();
    }
    press('SAVE');
  }
  const press = (name: string) =>
    [...element.querySelectorAll('button')]
      .find((one) => one.textContent.trim() === name)
      .click();

  it('begins with the name it has, and says what an empty one means', async () => {
    await show('Desk');
    expect(field().value).toBe('Desk');
    const hint = field().getAttribute('aria-describedby');
    expect(hint).toContain('grinder-name-hint');
    expect(element.querySelector('#grinder-name-hint').textContent).toContain(
      'GRINDER.RENAME_HINT',
    );

    TestBed.resetTestingModule();
    await show('');
    expect(field().value).toBe(OWN);
  });

  for (const { typed, label } of [
    { typed: '  Kitchen ', label: 'Kitchen' },
    { typed: '', label: '' },
    { typed: OWN, label: '' },
    { typed: 'x'.repeat(50), label: 'x'.repeat(40) },
  ]) {
    it(`gives back "${label}" for "${typed}"`, async () => {
      await show('Desk');
      await save(typed);
      expect(dismiss).toHaveBeenCalledOnceWith(label, 'named');
    });
  }

  it('takes no more signs than it stores', async () => {
    await show('Desk');
    expect(field().maxLength).toBe(40);
  });

  it('gives back nothing on Cancel', async () => {
    await show('Desk');
    press('CANCEL');
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
  });

  it('puts the focus into the field as the sheet opens, and resolves only a new name', async () => {
    await show('');
    document.body.append(element);
    const answers = [
      { role: 'named', data: 'Desk' },
      { role: 'cancel', data: undefined },
    ];
    const create = () =>
      Promise.resolve({
        present: () => Promise.resolve(),
        querySelector: (part: string) => element.querySelector(part),
        onWillDismiss: () => Promise.resolve(answers.shift()),
      });
    const ask = () =>
      GrinderNameSheetComponent.ask(
        { create } as unknown as ModalController,
        false,
        'Rename',
        { label: '', ownName: OWN },
      );
    expect(await ask()).toBe('Desk');
    expect(document.activeElement).toBe(field());
    expect(await ask()).toBeUndefined();
  });
});
