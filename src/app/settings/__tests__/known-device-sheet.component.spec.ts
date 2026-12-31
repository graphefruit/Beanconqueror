import { TestBed } from '@angular/core/testing';

import { ModalController, ModalOptions } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { KnownDeviceSheetComponent } from '../known-device-sheet.component';

describe('KnownDeviceSheetComponent', () => {
  let dismiss: jasmine.Spy;

  async function render(inputs: Record<string, unknown>) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      KNOWN_DEVICES: {
        ID: 'ID',
        NAME: 'Name',
        RENAME_ACTION: 'Umbenennen',
        FORGET_ACTION: 'Vergessen',
        FORGET_BUTTON: 'Vergessen',
        BREWS_STAY: 'Brühungen bleiben',
        FORGET_TITLE: 'Gerät vergessen?',
      },
      SAVE: 'Speichern',
      CANCEL: 'Abbrechen',
    });
    translate.use('de');
    const fixture = TestBed.createComponent(KnownDeviceSheetComponent);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const modal = document.createElement('ion-modal');
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    (modal as unknown as { dismiss: typeof dismiss }).dismiss = dismiss;
    modal.appendChild(element);
    document.body.appendChild(modal);
    return { fixture, element, modal };
  }

  afterEach(() => document.querySelector('ion-modal')?.remove());

  const DEVICE = {
    title: 'Büro',
    deviceId: '0D9F3B61-7A2E-4C85-B1D4-63A8F2C05E08',
    label: 'Büro',
    placeholder: 'LUNAR',
  };

  it('names the device, shows its whole id and offers renaming and forgetting as a menu', async () => {
    const { element } = await render(DEVICE);

    expect(element.querySelector('h1').textContent.trim()).toBe('Büro');
    expect(element.querySelector('.device-id').textContent).toContain(
      '0D9F3B61-7A2E-4C85-B1D4-63A8F2C05E08',
    );
    const menu = element.querySelector('[role="menu"]');
    expect(menu.getAttribute('aria-label')).toBe('Büro');
    const entries = [
      ...menu.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ];
    expect(
      entries.map((entry) => entry.textContent.replace(/\s+/g, ' ').trim()),
    ).toEqual(['Umbenennen', 'Vergessen Brühungen bleiben']);
    // One tab stop; the arrow keys move between the entries.
    expect(entries.map((entry) => entry.tabIndex)).toEqual([0, -1]);
    expect(entries[1].classList).toContain('danger');
    // Not connected: forgetting needs no question.
    expect(entries[1].getAttribute('aria-haspopup')).toBeNull();
  });

  it('says that forgetting a connected device opens a question', async () => {
    const { element } = await render({ ...DEVICE, asks: true });

    expect(element.querySelector('.forget').getAttribute('aria-haspopup')).toBe(
      'dialog',
    );
  });

  it('closes with forgetting chosen', async () => {
    const { element } = await render(DEVICE);

    element.querySelector<HTMLElement>('.forget').click();
    await Promise.resolve();

    expect(dismiss).toHaveBeenCalledOnceWith({ action: 'forget' }, 'chosen');
  });

  it('renames in a field below the id with Save and Cancel below each other, the name at most 40 characters', async () => {
    const { fixture, element } = await render(DEVICE);

    element.querySelector<HTMLElement>('.rename').click();
    fixture.detectChanges();
    await fixture.whenStable();

    const field = element.querySelector<HTMLIonInputElement>('ion-input');
    expect(field.label).toBe('Name');
    expect(field.placeholder).toBe('LUNAR');
    expect(field.maxlength).toBe(40);
    expect(field.value).toBe('Büro');
    expect(element.querySelector('[role="menu"]')).toBeNull();
    const buttons = [
      ...element.querySelectorAll<HTMLElement>('.bq-answers ion-button'),
    ];
    expect(buttons.map((button) => button.textContent.trim())).toEqual([
      'Speichern',
      'Abbrechen',
    ]);

    const input = await field.getInputElement();
    input.value = `  ${'x'.repeat(45)} `;
    buttons[0].click();
    await fixture.whenStable();

    expect(dismiss).toHaveBeenCalledOnceWith(
      { action: 'rename', label: 'x'.repeat(40) },
      'chosen',
    );
  });

  it('saves with Enter in the field, but not with the Enter that chose to rename', async () => {
    const { fixture, element } = await render(DEVICE);
    element.querySelector<HTMLElement>('.rename').click();
    fixture.detectChanges();
    await fixture.whenStable();
    const field = element.querySelector<HTMLIonInputElement>('ion-input');
    const input = await field.getInputElement();
    const enter = (type: string, repeat = false) =>
      input.dispatchEvent(
        new KeyboardEvent(type, { key: 'Enter', bubbles: true, repeat }),
      );

    // Still held down from the entry of the menu, then let go in the field.
    enter('keydown', true);
    enter('keyup');
    await fixture.whenStable();
    expect(dismiss).not.toHaveBeenCalled();

    input.value = 'Küche';
    enter('keydown');
    await fixture.whenStable();
    expect(dismiss).toHaveBeenCalledOnceWith(
      { action: 'rename', label: 'Küche' },
      'chosen',
    );
  });

  it('goes back to the menu on Cancel without closing', async () => {
    const { fixture, element } = await render(DEVICE);
    element.querySelector<HTMLElement>('.rename').click();
    fixture.detectChanges();
    await fixture.whenStable();

    element
      .querySelector<HTMLElement>('.bq-answers ion-button.bq-text')
      .click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(element.querySelector('[role="menu"]')).not.toBeNull();
    expect(dismiss).not.toHaveBeenCalled();
  });

  it('asks before a connected device is forgotten, forgetting filled and Cancel below', async () => {
    const { element } = await render({
      question: 'Büro · 5E08 wird getrennt und nicht mehr verwendet.',
    });

    expect(element.querySelector('h1').textContent.trim()).toBe(
      'Gerät vergessen?',
    );
    expect(element.querySelector('.question').textContent).toBe(
      'Büro · 5E08 wird getrennt und nicht mehr verwendet.',
    );
    const [forget, cancel] = [
      ...element.querySelectorAll<HTMLElement>('.bq-answers ion-button'),
    ];
    expect(forget.textContent.trim()).toBe('Vergessen');
    expect(forget.getAttribute('expand')).toBe('block');
    cancel.click();
    await Promise.resolve();
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');

    forget.click();
    await Promise.resolve();
    expect(dismiss).toHaveBeenCalledWith({ action: 'forget' }, 'chosen');
  });

  it('opens on its title', async () => {
    const title = document.createElement('h1');
    title.tabIndex = -1;
    document.body.appendChild(title);
    const modalController = {
      create: () =>
        Promise.resolve({
          present: () => Promise.resolve(),
          querySelector: (selector: string) =>
            selector === 'h1' ? title : null,
          onWillDismiss: () => Promise.resolve({ role: 'cancel' }),
        }),
    } as unknown as ModalController;

    await KnownDeviceSheetComponent.open(modalController, false, {
      ...DEVICE,
      asks: false,
    });

    expect(document.activeElement).toBe(title);
    title.remove();
  });

  it('opens as a sheet named after the device and as an alert dialog for the question', async () => {
    const created: ModalOptions[] = [];
    const answers = [
      { data: { action: 'rename', label: 'Küche' }, role: 'chosen' },
      { role: 'cancel' },
      { data: { action: 'forget' }, role: 'chosen' },
    ];
    const modalController = {
      create: (options: ModalOptions) => {
        created.push(options);
        const answer = answers.shift();
        return Promise.resolve({
          present: () => Promise.resolve(),
          querySelector: () => null,
          onWillDismiss: () => Promise.resolve(answer),
        });
      },
    } as unknown as ModalController;
    const props = { ...DEVICE, asks: false };

    expect(
      await KnownDeviceSheetComponent.open(modalController, false, props),
    ).toEqual({
      action: 'rename',
      label: 'Küche',
    });
    expect(
      await KnownDeviceSheetComponent.open(modalController, true, props),
    ).toBeUndefined();
    expect(
      await KnownDeviceSheetComponent.ask(
        modalController,
        false,
        'Frage',
        'Gerät vergessen?',
      ),
    ).toBeTrue();

    expect(created[0].componentProps).toEqual(props);
    expect(created[0].htmlAttributes).toEqual({ 'aria-label': 'Büro' });
    expect(created[1].breakpoints).toBeUndefined();
    expect(created[2].componentProps).toEqual({ question: 'Frage' });
    expect(created[2].htmlAttributes).toEqual({
      'aria-label': 'Gerät vergessen?',
      role: 'alertdialog',
    });
  });
});
