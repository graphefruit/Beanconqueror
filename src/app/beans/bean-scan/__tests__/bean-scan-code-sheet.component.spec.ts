import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { UILog } from '../../../../services/uiLog';
import { BeanScanCodeSheetComponent } from '../bean-scan-code-sheet.component';
import { SCAN_PLUGINS } from '../scan-plugins';

describe('BeanScanCodeSheetComponent', () => {
  let dismiss: jasmine.Spy;
  let announce: jasmine.Spy;
  let read: jasmine.Spy;
  let fixture: ComponentFixture<BeanScanCodeSheetComponent>;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    announce = jasmine.createSpy('announce').and.returnValue(true);
    read = jasmine.createSpy('read').and.resolveTo({ value: '', type: '' });
    TestBed.configureTestingModule({
      imports: [BeanScanCodeSheetComponent, TranslateModule.forRoot()],
      providers: [
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss } },
        { provide: Announcer, useValue: { announce } },
        {
          provide: SCAN_PLUGINS,
          useValue: { camera: {}, clipboard: { read } },
        },
        { provide: UILog, useValue: { warn: () => undefined } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    fixture = TestBed.createComponent(BeanScanCodeSheetComponent);
    fixture.autoDetectChanges();
  });

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function button(name: string): HTMLElement {
    return [...element().querySelectorAll<HTMLElement>('ion-button')].find(
      (candidate) => candidate.textContent.trim() === name,
    );
  }

  function type(value: string): void {
    const input = element().querySelector('ion-input');
    input.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
  }

  async function error(): Promise<string> {
    await fixture.whenStable();
    return element().querySelector('.error')?.textContent.trim() ?? '';
  }

  it('names its field and describes what to type', () => {
    const input = element().querySelector('ion-input');

    expect(element().querySelector('#bean-scan-code-label').textContent).toBe(
      'Code or link',
    );
    expect(input.getAttribute('aria-labelledby')).toBe('bean-scan-code-label');
    expect(input.getAttribute('aria-describedby')).toBe('bean-scan-code-hint');
  });

  it('asks for a code when the field is empty, said at once', async () => {
    button('Load').click();

    expect(await error()).toBe('Enter a code or link.');
    expect(announce).toHaveBeenCalledOnceWith(
      'Enter a code or link.',
      'assertive',
    );
    expect(
      element().querySelector('ion-input').getAttribute('aria-invalid'),
    ).toBe('true');
    expect(dismiss).not.toHaveBeenCalled();
  });

  it('refuses text that is no code of the app until it is changed', async () => {
    type('hello');
    button('Load').click();
    expect(await error()).toBe(
      'This is not a BeanConqueror code. Check the link or the 8 characters.',
    );

    type('hello2');
    expect(await error()).toBe('');
  });

  it('closes with the link of the roaster code', async () => {
    type('b41c 09f2');
    button('Load').click();
    await fixture.whenStable();

    expect(dismiss).toHaveBeenCalledOnceWith(
      'https://beanconqueror.com/?qr=b41c09f2',
      'loaded',
      BeanScanCodeSheetComponent.COMPONENT_ID,
    );
  });

  it('pastes from the clipboard', async () => {
    read.and.resolveTo({ value: ' https://beanconqueror.com/?qr=e7ada0a6 ' });

    button('Paste').click();
    await fixture.whenStable();
    button('Load').click();
    await fixture.whenStable();

    expect(dismiss).toHaveBeenCalledOnceWith(
      'https://beanconqueror.com/?qr=e7ada0a6',
      'loaded',
      BeanScanCodeSheetComponent.COMPONENT_ID,
    );
  });

  it('tells when there is nothing to paste', async () => {
    read.and.rejectWith(new Error('Clipboard is empty'));

    button('Paste').click();

    expect(await error()).toBe('There is nothing to paste in the clipboard.');
  });

  it('closes without a link', async () => {
    const close = element().querySelector<HTMLElement>(
      'ion-buttons ion-button',
    );

    close.click();
    await fixture.whenStable();

    expect(dismiss).toHaveBeenCalledOnceWith(
      undefined,
      'cancel',
      BeanScanCodeSheetComponent.COMPONENT_ID,
    );
  });

  it('opens as a sheet and resolves the loaded link', async () => {
    const present = jasmine.createSpy('present').and.resolveTo();
    const modal = {
      present,
      querySelector: () => ({ setFocus: () => Promise.resolve() }),
      onWillDismiss: () => Promise.resolve({ data: 'L', role: 'loaded' }),
    };
    const create = jasmine.createSpy('create').and.resolveTo(modal);

    const link = await BeanScanCodeSheetComponent.ask(
      { create } as unknown as ModalController,
      TestBed.inject(TranslateService),
      false,
    );

    expect(link).toBe('L');
    expect(create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        cssClass: 'bq-sheet',
        breakpoints: [0, 1],
        htmlAttributes: { 'aria-label': 'Enter code' },
      }),
    );
  });
});
