import './load-first';

import { TestBed } from '@angular/core/testing';

import { SanremoApiError } from '../../../classes/preparationDevice/sanremo/sanremo-api';
import { ChoiceSheetComponent } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { packSanremoProfile } from '../../../stores/sanremo/profile-codec';
import { encodeBase64Url } from '../../../stores/sanremo/profile-share';
import {
  dismissed,
  inModal,
  RECIPE,
  SanremoTestBed,
  setUpSanremo,
  slotEntry,
  textOf,
} from '../../../test-utils/sanremo-testing';
import { SrConfirmSheetComponent } from '../sr-confirm-sheet.component';
import { SR_APPLY } from '../sr-sheet';
import { SrUploadSheetComponent } from '../sr-upload-sheet.component';

const DATA = encodeBase64Url(packSanremoProfile(RECIPE.profile));

describe('SrUploadSheetComponent', () => {
  let bed: SanremoTestBed;
  let modal: HTMLElement & { canDismiss?: boolean };

  beforeEach(() => {
    bed = setUpSanremo();
    dismissed.calls.reset();
  });

  async function render(profile = RECIPE.profile, powerRev?: number) {
    const fixture = TestBed.createComponent(SrUploadSheetComponent);
    const element = fixture.nativeElement as HTMLElement;
    inModal(element);
    modal = element.parentElement;
    fixture.componentRef.setInput('machineUuid', 'you');
    fixture.componentRef.setInput('machine', {
      detected: () => true,
      youmod: () => ({ detected: true, powerRev }),
      upload: bed.upload,
    });
    fixture.componentRef.setInput('profileId', 'own');
    fixture.componentRef.setInput('name', 'Blooming 18 g');
    fixture.componentRef.setInput('profile', profile);
    fixture.componentRef.setInput('data', DATA);
    await fixture.whenStable();
    const button = (text: string) =>
      [...element.querySelectorAll<HTMLElement>('ion-button, ion-item')].find(
        (one) => textOf(one).includes(text),
      );
    return { fixture, element, button };
  }

  it('offers the keys with what lies there now, P1 chosen', async () => {
    bed.store.slots.set([
      slotEntry({
        slot: 5,
        name: 'Blooming 18 g',
        profile: 'own',
        data: 'old',
      }),
    ]);
    const { element, button } = await render();

    expect(textOf(element.querySelector('h1'))).toBe('Load onto the machine');
    expect(textOf(element.querySelector('.sr-text'))).toBe(
      'Blooming 18 g · 2 stages · checked',
    );
    const radios = [...element.querySelectorAll('ion-radio')].map((radio) =>
      radio.getAttribute('aria-label'),
    );
    expect(radios).toEqual([
      'P1 · slot 1, there now: Damian LRv3, built in',
      'P2 · slot 6, there now: Blooming 18 g, an older version',
      'P3 · slot 11, there now: Adaptive Ladder, built in',
    ]);
    expect(textOf(button('Load onto'))).toBe('Load onto P1');
  });

  it('heads the sheet with its title and closes it on ✕ without an answer', async () => {
    const { element } = await render();

    expect(textOf(element.querySelector('app-sheet-head h1'))).toBe(
      'Load onto the machine',
    );
    expect(element.querySelector('ion-header')).toBeNull();
    element
      .querySelector<HTMLButtonElement>('app-sheet-head button.close')
      .click();
    expect(dismissed.calls.allArgs()).toEqual([[undefined, 'cancel']]);
  });

  it('asks before a built-in profile is overwritten and does nothing on Cancel', async () => {
    const { fixture, button } = await render();
    bed.modals.results.push({ role: 'cancel' });

    button('Load onto P1').click();
    await fixture.whenStable();

    const question = bed.modals.propsOf(SrConfirmSheetComponent);
    expect(question.title).toBe('Overwrite P1?');
    expect(question.text).toContain('built-in profile “Damian LRv3”');
    expect(bed.commands.recordSlot).not.toHaveBeenCalled();
    expect(bed.upload).not.toHaveBeenCalled();
  });

  it('notes the slot as unknown first, sends with progress, then notes it as sent', async () => {
    const { fixture, element, button } = await render();
    bed.modals.results.push({ role: SR_APPLY });
    let progress: (sent: number, total: number) => void;
    let finish: () => void;
    bed.upload.and.callFake(
      (_profile, _slot, options: { onProgress: typeof progress }) => {
        progress = options.onProgress;
        return new Promise<void>((resolve) => (finish = resolve));
      },
    );

    button('Load onto P1').click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    progress(148, 262);
    await fixture.whenStable();

    expect(bed.commands.recordSlot.calls.argsFor(0)).toEqual([
      'you',
      0,
      { id: 'own', name: 'Blooming 18 g', data: DATA },
      'unknown',
      jasmine.any(Number),
    ]);
    expect(bed.upload.calls.argsFor(0)[1]).toBe(0);
    expect(textOf(element.querySelector('h1'))).toBe('Loading');
    expect(textOf(element.querySelector('app-sheet-head h1'))).toBe('Loading');
    expect(element.querySelector('app-sheet-head button.close')).toBeNull();
    expect(modal.canDismiss).toBeFalse();
    const bar = element.querySelector('[role=progressbar]');
    expect(bar.getAttribute('aria-label')).toBe('148 of 262 values sent');
    expect(bar.getAttribute('aria-valuenow')).toBe('148');

    finish();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(bed.commands.recordSlot.calls.argsFor(1)[3]).toBe('sent');
    expect(modal.canDismiss).toBeTrue();
    expect(textOf(element.querySelector('h1'))).toBe('Sent to P1');
    expect(element.querySelector('app-sheet-head button.close')).not.toBeNull();
    const status = element.querySelector('[role=status]');
    expect(textOf(status.querySelector('.strong'))).toBe('Sent, not confirmed');
    expect(textOf(status.querySelector('.sr-value'))).toBe(
      'The machine does not confirm loading. A test shot with P1 shows whether it worked.',
    );
    button('Done').click();
    expect(dismissed).toHaveBeenCalledWith(undefined, 'cancel');
  });

  it('loads the same version again without asking and stops on Stop loading', async () => {
    bed.store.slots.set([slotEntry({ slot: 0, profile: 'own', data: DATA })]);
    const { fixture, element, button } = await render();
    bed.upload.and.callFake(
      (_p, _s, options: { signal: AbortSignal }) =>
        new Promise<void>((_resolve, reject) =>
          options.signal.addEventListener('abort', () =>
            reject(new SanremoApiError('ABORTED')),
          ),
        ),
    );

    button('Load onto P1').click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    expect(bed.modals.created.length).toBe(0);
    button('Stop loading').click();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(textOf(element.querySelector('h1'))).toBe('Not loaded');
    expect(textOf(element.querySelector('[role=alert] .sr-value'))).toBe(
      'Cancelled. What lies on P1 now is not known.',
    );
    expect(bed.commands.recordSlot.calls.count()).toBe(1);
  });

  it('sends nothing when the journal cannot note the slot', async () => {
    bed.store.slots.set([slotEntry({ slot: 0, profile: 'own', data: DATA })]);
    bed.commands.recordSlot.and.resolveTo(false);
    const { fixture, element, button } = await render();

    button('Load onto P1').click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(bed.upload).not.toHaveBeenCalled();
    expect(textOf(element.querySelector('[role=alert]'))).toContain(
      'could not note the slot, so nothing was sent',
    );
  });

  it('chooses one of the slots 12 to 16 and loads there', async () => {
    const { fixture, element, button } = await render();
    bed.modals.results.push({ data: 12, role: 'choose' });

    button('Slots 12 to 16').click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    const choice = bed.modals.propsOf(ChoiceSheetComponent);
    expect(choice.options).toContain(
      jasmine.objectContaining({
        value: 12,
        label: 'Slot 13',
        hint: 'there now: not known',
      }),
    );
    expect(textOf(button('Load onto'))).toBe('Load onto Slot 13');
    expect(textOf(element.querySelector('.visually-hidden'))).toBe(
      'Slot 13, there now: not known',
    );
  });

  it('loads a pulse profile only onto a firmware that knows it', async () => {
    const [first] = RECIPE.profile.stages;
    const pulse = {
      ...RECIPE.profile,
      stages: [{ ...first, mode: 3, shape: 10 }],
    };

    const old = await render(pulse, 158);
    expect(old.element.querySelector('.sr-note').textContent).toContain(
      'YOUmod Power 12.53',
    );
    expect(
      (old.button('Load onto') as HTMLIonButtonElement).disabled,
    ).toBeTrue();

    const current = await render(pulse, 181);
    expect(
      (current.button('Load onto') as HTMLIonButtonElement).disabled,
    ).toBeFalse();
  });

  it('keeps a profile the machine would refuse from being loaded', async () => {
    const { element, button } = await render({ ...RECIPE.profile, pmax: 100 });

    expect(textOf(element.querySelector('.sr-text'))).toBe(
      'Blooming 18 g · 2 stages · cannot be loaded',
    );
    expect(element.querySelector('.sr-note').textContent).toContain('9.0 bar');
    expect((button('Load onto') as HTMLIonButtonElement).disabled).toBeTrue();
  });
});
