import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { UILog } from '../../../../services/uiLog';
import { drainMicrotasks } from '../../../../test-utils/fake-clock';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { BeanScanCodeSheetComponent } from '../bean-scan-code-sheet.component';
import { SCAN_PLUGINS } from '../scan-plugins';

/** More turns than Ionic takes to see a changed class and to draw again. */
const TURNS_TO_DRAW = 10;

describe('BeanScanCodeSheetComponent', () => {
  let dismiss: jasmine.Spy;
  let announce: jasmine.Spy;
  let read: jasmine.Spy;
  let fixture: ComponentFixture<BeanScanCodeSheetComponent>;

  beforeEach(() => {
    runFramesAtOnce();
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    announce = jasmine.createSpy('announce').and.returnValue(true);
    read = jasmine.createSpy('read').and.resolveTo({ value: '', type: '' });
    TestBed.configureTestingModule({
      imports: [BeanScanCodeSheetComponent],
      providers: [
        provideTranslateService(),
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

  // As on a phone: Ionic has drawn the field before anyone types or taps.
  beforeEach(() => field());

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

  /** The native field once Ionic has drawn it and seen its classes. */
  async function field(): Promise<HTMLInputElement> {
    await fixture.whenStable();
    await customElements.whenDefined('ion-input');
    const host = element().querySelector('ion-input');
    // Ionic sees a changed class through a MutationObserver, then draws again.
    for (let turn = 0; turn < TURNS_TO_DRAW; turn++) {
      await drainMicrotasks();
    }
    return host.querySelector('input');
  }

  /** What the screen reader reads after the name of the field. */
  async function description(): Promise<string> {
    const input = await field();
    return (input.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => element().querySelector(`[id="${id}"]`)?.textContent.trim())
      .filter(Boolean)
      .join(' ');
  }

  async function error(): Promise<string> {
    await field();
    return element().querySelector('#bean-scan-code-error').textContent.trim();
  }

  const HINT =
    '8 characters below the QR code (e.g. b41c 09f2) or a BeanConqueror link.';

  it('names its field and describes what to type', async () => {
    const input = await field();

    expect(element().querySelector('#bean-scan-code-label').textContent).toBe(
      'Code or link',
    );
    expect(input.getAttribute('aria-labelledby')).toBe('bean-scan-code-label');
    expect(await description()).toBe(HINT);
    expect(input.getAttribute('aria-invalid')).not.toBe('true');
    // Without an error its line takes no room (:empty).
    expect(
      element().querySelector('#bean-scan-code-error').matches(':empty'),
    ).toBeTrue();
  });

  // Ionic's own hint lies inside the frame of the field and gives way to the error.
  it('keeps the hint below the field, outside its frame, and adds the error below it', async () => {
    button('Load').click();
    expect(await error()).toBe('Enter a code or link.');

    const host = element().querySelector('ion-input');
    const hint = element().querySelector('#bean-scan-code-hint');
    expect(host.contains(hint)).toBeFalse();
    expect(hint.textContent.trim()).toBe(HINT);
    expect(
      hint.compareDocumentPosition(
        element().querySelector('#bean-scan-code-error'),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('asks for a code when the field is empty, on the field itself', async () => {
    button('Load').click();

    expect(await error()).toBe('Enter a code or link.');
    const input = await field();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(await description()).toBe(`${HINT} Enter a code or link.`);
    expect(
      element().querySelector('#bean-scan-code-error').getAttribute('role'),
    ).toBe('alert');
    // The error text of the field is an alert; a second announcement would repeat it.
    expect(announce).not.toHaveBeenCalled();
    expect(dismiss).not.toHaveBeenCalled();
  });

  it('refuses text that is no code of the app until it is changed', async () => {
    type('hello');
    // A tap comes frames after the last key, once Ionic has drawn the value.
    await field();
    button('Load').click();
    expect(await error()).toBe(
      'This is not a BeanConqueror code. Check the link or the 8 characters.',
    );

    type('hello2');
    expect(await error()).toBe('');
  });

  it('keeps the error when the tap on Load takes the focus from the field', async () => {
    type('hello');
    await field();
    button('Load').click();
    element()
      .querySelector('ion-input')
      .dispatchEvent(new CustomEvent('ionBlur'));
    // Ionic's form binding sets the field's classes again a frame after a blur.
    await new Promise((resolve) => requestAnimationFrame(resolve));

    expect(await error()).toBe(
      'This is not a BeanConqueror code. Check the link or the 8 characters.',
    );
    expect((await field()).getAttribute('aria-invalid')).toBe('true');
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
      onDidDismiss: () => Promise.resolve({ data: 'L', role: 'loaded' }),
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

  it('resolves once the sheet is gone, so the page moves focus after Ionic gave it back', async () => {
    let gone: (detail: { data: string; role: string }) => void = () =>
      undefined;
    const didDismiss = new Promise<{ data: string; role: string }>(
      (resolve) => (gone = resolve),
    );
    const modal = {
      present: () => Promise.resolve(),
      querySelector: () => ({ setFocus: () => Promise.resolve() }),
      onWillDismiss: () => Promise.resolve({ data: 'L', role: 'loaded' }),
      onDidDismiss: () => didDismiss,
    };
    let link: string | undefined;

    void BeanScanCodeSheetComponent.ask(
      { create: () => Promise.resolve(modal) } as unknown as ModalController,
      TestBed.inject(TranslateService),
      false,
    ).then((value) => (link = value));
    await new Promise((resolve) => setTimeout(resolve));
    expect(link).toBeUndefined();

    gone({ data: 'L', role: 'loaded' });
    await new Promise((resolve) => setTimeout(resolve));
    expect(link).toBe('L');
  });
});
