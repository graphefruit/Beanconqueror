import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { RequiredFields } from '../../../../services/a11y/required-fields.service';
import {
  ANSWERED_ROLE,
  MillRebuiltSheetComponent,
} from '../mill-rebuilt-sheet.component';

describe('MillRebuiltSheetComponent', () => {
  let fixture: ComponentFixture<MillRebuiltSheetComponent>;
  let modal: HTMLElement & { dismiss: jasmine.Spy };
  let report: jasmine.Spy;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function answers(): HTMLElement[] {
    return [...element().querySelectorAll<HTMLElement>('ion-item[button]')];
  }

  function type(index: number, value: string): void {
    element()
      .querySelectorAll('ion-input')
      [index].dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
  }

  async function show(unfitting: number, askBaseName = true): Promise<void> {
    fixture = TestBed.createComponent(MillRebuiltSheetComponent);
    fixture.componentRef.setInput('brews', 12);
    fixture.componentRef.setInput('unfitting', unfitting);
    fixture.componentRef.setInput('askBaseName', askBaseName);
    modal.append(element());
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    report = jasmine.createSpy('report').and.resolveTo();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [{ provide: RequiredFields, useValue: { report } }],
    });
    TestBed.overrideComponent(MillRebuiltSheetComponent, {
      set: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      MILL_BURR_BASE_NAME: 'Original',
      MILL_REBUILT_TEXT_OTHER: '{{count}} brews were made with the old scale.',
      MILL_REBUILT_NO_HINT_ALL: 'All fit.',
      MILL_REBUILT_NO_HINT_ONE: '1 does not fit.',
      MILL_REBUILT_NO_HINT_OTHER: '{{count}} do not fit.',
    });
    translate.use('en');
    modal = Object.assign(document.createElement('ion-modal'), {
      dismiss: jasmine.createSpy('dismiss').and.resolveTo(true),
    });
    document.body.append(modal);
  });

  afterEach(() => modal.remove());

  it('offers both answers without a default, each title and line as one button', async () => {
    await show(22);
    expect(element().querySelector('.lead')?.textContent).toBe(
      '12 brews were made with the old scale.',
    );
    expect(
      answers().map((answer) =>
        answer.textContent?.replace(/\s+/g, ' ').trim(),
      ),
    ).toEqual([
      'MILL_REBUILT_YES MILL_REBUILT_YES_HINT',
      'MILL_REBUILT_NO 22 do not fit.',
    ]);
  });

  it('"No, the scale was wrong" answers at once and says when all fit', async () => {
    await show(0);
    expect(answers()[1].textContent).toContain('All fit.');
    answers()[1].dispatchEvent(new Event('click'));
    expect(modal.dismiss).toHaveBeenCalledOnceWith(
      { rebuilt: false },
      ANSWERED_ROLE,
    );
  });

  it('"Yes, rebuilt" names both burrs before answering', async () => {
    await show(1);
    expect(answers()[1].textContent).toContain('1 does not fit.');
    answers()[0].dispatchEvent(new Event('click'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(element().querySelectorAll('ion-input').length).toBe(2);

    element()
      .querySelector('ion-footer ion-button')
      ?.dispatchEvent(new Event('click'));
    await fixture.whenStable();
    expect(report).toHaveBeenCalledTimes(1);
    expect(modal.dismiss).not.toHaveBeenCalled();

    type(0, ' Stock ');
    type(1, 'Red Clix');
    element()
      .querySelector('ion-footer ion-button')
      ?.dispatchEvent(new Event('click'));
    await fixture.whenStable();
    expect(modal.dismiss).toHaveBeenCalledOnceWith(
      { rebuilt: true, baseName: 'Stock', name: 'Red Clix' },
      ANSWERED_ROLE,
    );
  });

  it('asks only the new name for burrs, and cancels with the close button', async () => {
    await show(1, false);
    answers()[0].dispatchEvent(new Event('click'));
    fixture.detectChanges();
    expect(element().querySelectorAll('ion-input').length).toBe(1);
    element()
      .querySelector('ion-header ion-button')
      ?.dispatchEvent(new Event('click'));
    expect(modal.dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
  });
});
