import { TestBed } from '@angular/core/testing';

import { IonModalToken, ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { ScaleRole } from '../../../../interfaces/settings/iScaleSetup';
import {
  openScaleRoleSheet,
  ScaleRoleSheetComponent,
} from '../scale-role-sheet.component';

describe('ScaleRoleSheetComponent', () => {
  let dismiss: jasmine.Spy;

  async function render(props: {
    role?: ScaleRole;
    otherRole?: ScaleRole;
  }): Promise<HTMLElement> {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: IonModalToken, useValue: { dismiss } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    const fixture = TestBed.createComponent(ScaleRoleSheetComponent);
    // In the document, so the chosen role can take the focus.
    document.body.appendChild(fixture.nativeElement as HTMLElement);
    fixture.componentRef.setInput('name', 'Acaia Pearl S');
    fixture.componentRef.setInput('role', props.role);
    fixture.componentRef.setInput('otherName', 'Bookoo Themis');
    fixture.componentRef.setInput('otherRole', props.otherRole);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() =>
    document
      .querySelectorAll('body > app-scale-role-sheet')
      .forEach((sheet) => sheet.remove()),
  );

  function radios(element: HTMLElement): HTMLElement[] {
    return [...element.querySelectorAll<HTMLElement>('[role="radio"]')];
  }

  function hint(element: HTMLElement, radio: HTMLElement): string {
    return (
      element.querySelector(`#${radio.getAttribute('aria-describedby')}`)
        ?.textContent ?? ''
    );
  }

  it('says the swap only where the other scale really gets another role', async () => {
    const element = await render({ role: 'filter', otherRole: 'espresso' });
    const [all, espresso, filter] = radios(element);

    expect(element.querySelector('.sub')?.textContent).toBe('Acaia Pearl S');
    expect(filter.getAttribute('aria-checked')).toBe('true');
    expect(hint(element, all)).toBe('When no other scale fits.');
    expect(hint(element, espresso)).toBe(
      'Espresso and Baristamode.\nUntil now Bookoo Themis – it becomes “Filter”.',
    );
    expect(hint(element, filter)).toBe('Pourover, Immersion, Pot & machine.');
    expect(radios(element).some((radio) => radio.ariaDisabled)).toBeFalse();
  });

  it('names each role by its word alone and takes the focus on the chosen one', async () => {
    const element = await render({ role: 'filter', otherRole: 'espresso' });
    const [, espresso, filter] = radios(element);
    const name = (radio: HTMLElement) =>
      element.querySelector(`#${radio.getAttribute('aria-labelledby')}`)
        ?.textContent;

    expect(name(espresso)).toBe('Espresso');
    expect(
      element
        .querySelector('[role="radiogroup"]')
        ?.getAttribute('aria-labelledby'),
    ).toBe('scale-role-title');
    expect(document.activeElement).toBe(filter);
  });

  it('keeps "Everything" with the first scale while a second one is added', async () => {
    const element = await render({ otherRole: 'all' });
    const [all, espresso] = radios(element);

    expect(all.getAttribute('aria-disabled')).toBe('true');
    expect(hint(element, all)).toContain(
      'Bookoo Themis is already used for everything.',
    );
    expect(espresso.getAttribute('aria-disabled')).toBeNull();
    expect(radios(element).map((radio) => radio.ariaChecked)).toEqual([
      'false',
      'false',
      'false',
    ]);
  });

  it('closes with the chosen role, or without one', async () => {
    const element = await render({ role: 'all', otherRole: 'filter' });

    radios(element)[1].click();
    expect(dismiss).toHaveBeenCalledWith('espresso', 'choose');

    element.querySelector<HTMLElement>('app-sheet-head .close').click();
    expect(dismiss).toHaveBeenCalledWith(undefined, 'cancel');
  });

  it('opens as a sheet named by its title and the scale, and resolves the role', async () => {
    const modal = {
      present: jasmine.createSpy('present').and.resolveTo(),
      onWillDismiss: jasmine
        .createSpy('onWillDismiss')
        .and.resolveTo({ data: 'filter', role: 'choose' }),
    };
    const create = jasmine.createSpy('create').and.resolveTo(modal);
    const translate = {
      instant: (key: string) =>
        key === 'SCALE_ROLE.USE_FOR' ? 'Use for' : key,
    } as TranslateService;
    const props = {
      name: 'Acaia Pearl S',
      role: 'all' as const,
      otherName: 'Bookoo Themis',
      otherRole: 'filter' as const,
    };

    const role = await openScaleRoleSheet(
      { create } as unknown as ModalController,
      translate,
      false,
      props,
    );

    expect(role).toBe('filter');
    expect(create.calls.mostRecent().args[0]).toEqual(
      jasmine.objectContaining({
        componentProps: props,
        htmlAttributes: { 'aria-label': 'Use for, Acaia Pearl S' },
      }),
    );
    modal.onWillDismiss.and.resolveTo({ role: 'cancel' });
    expect(
      await openScaleRoleSheet(
        { create } as unknown as ModalController,
        translate,
        true,
        props,
      ),
    ).toBeUndefined();
  });
});
