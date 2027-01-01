import './load-first';

import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { ShareService } from '../../../services/shareService/share-service.service';
import { UIHelper } from '../../../services/uiHelper';
import { sanremoTestProfile } from '../../../stores/sanremo/__tests__/sanremo-test-profiles';
import { readSanremoLink } from '../../../stores/sanremo/own-profile-rules';
import {
  encodeYmr1,
  sanremoProfileLink,
} from '../../../stores/sanremo/profile-share';
import {
  dismissed,
  FakeModals,
  inModal,
  RECIPE,
  SanremoTestBed,
  setUpSanremo,
  textOf,
} from '../../../test-utils/sanremo-testing';
import { SrConfirmSheetComponent } from '../sr-confirm-sheet.component';
import { SrExitSheetComponent } from '../sr-exit-sheet.component';
import { SrImportSheetComponent } from '../sr-import-sheet.component';
import { SrShareSheetComponent } from '../sr-share-sheet.component';
import { SR_APPLY, SR_DELETE } from '../sr-sheet';
import { SrStageSheetComponent } from '../sr-stage-sheet.component';
import { SrValueSheetComponent } from '../sr-value-sheet.component';

async function render<T>(component: Type<T>, inputs: Record<string, unknown>) {
  const fixture = TestBed.createComponent(component);
  inModal(fixture.nativeElement as HTMLElement);
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  await fixture.whenStable();
  return { fixture, element: fixture.nativeElement as HTMLElement };
}

/** A button by its text; "Close" is the icon button in the head. */
function buttons(element: HTMLElement, text: string): HTMLElement {
  if (text === 'Close') {
    return element.querySelector<HTMLElement>('app-sheet-head button.close');
  }
  return [
    ...element.querySelectorAll<HTMLElement>('ion-button, button, ion-item'),
  ].find((button) => textOf(button).includes(text));
}

describe('Sanremo profile sheets', () => {
  let bed: SanremoTestBed;
  let dismiss: jasmine.Spy;
  const share = {
    shareLink: jasmine.createSpy('shareLink'),
    shareFile: jasmine.createSpy('shareFile'),
  };
  const copyToClipboard = jasmine.createSpy('copyToClipboard');

  beforeEach(() => {
    bed = setUpSanremo([
      { provide: ShareService, useValue: share },
      { provide: UIHelper, useValue: { copyToClipboard } },
    ]);
    dismissed.calls.reset();
    share.shareLink.calls.reset();
    share.shareFile.calls.reset();
    dismiss = dismissed;
  });

  describe('heads', () => {
    const heads: [string, Type<unknown>, Record<string, unknown>, string][] = [
      [
        'question',
        SrConfirmSheetComponent,
        { title: 'Overwrite P1?', text: 'x', confirm: 'Overwrite' },
        'Overwrite P1?',
      ],
      ['end condition', SrExitSheetComponent, {}, 'End condition'],
      [
        'profile from a link',
        SrImportSheetComponent,
        { reading: { ok: false, error: 'CHECKSUM' }, language: 'en' },
        'Link damaged',
      ],
      ['share', SrShareSheetComponent, { recipe: RECIPE }, 'Share profile'],
      [
        'value',
        SrValueSheetComponent,
        { title: 'Name', field: { kind: 'text', value: 'A', maxLength: 9 } },
        'Name',
      ],
      [
        'stage',
        SrStageSheetComponent,
        {
          stage: sanremoTestProfile().stages[0],
          index: 0,
          count: 2,
          language: 'en',
        },
        'Stage 1',
      ],
    ];

    for (const [name, component, inputs, title] of heads) {
      it(`gives the ${name} sheet its title as heading and closes it on ✕ without an answer`, async () => {
        const { element } = await render(component, inputs);

        expect(textOf(element.querySelector('app-sheet-head h1'))).toBe(title);
        expect(element.querySelector('ion-header')).toBeNull();
        element
          .querySelector<HTMLButtonElement>('app-sheet-head button.close')
          .click();
        expect(dismiss.calls.allArgs()).toEqual([[undefined, 'cancel']]);
      });
    }
  });

  describe('the question', () => {
    it('asks with Cancel first and resolves true only for the answer', async () => {
      const { element } = await render(SrConfirmSheetComponent, {
        title: 'Overwrite P1?',
        text: 'It holds a profile.',
        confirm: 'Overwrite',
      });

      expect(textOf(element.querySelector('h1'))).toBe('Overwrite P1?');
      expect(element.querySelector('[data-sr-focus]').textContent).toContain(
        'Cancel',
      );
      buttons(element, 'Overwrite').click();
      buttons(element, 'Cancel').click();
      expect(dismiss.calls.allArgs()).toEqual([
        [undefined, SR_APPLY],
        [undefined, 'cancel'],
      ]);

      bed.modals.results.push({ role: SR_APPLY }, { role: 'backdrop' });
      const modal = TestBed.inject(ModalController);
      const props = { title: 't', text: 'x', confirm: 'y' };
      expect(await SrConfirmSheetComponent.ask(modal, false, props)).toBeTrue();
      expect(
        await SrConfirmSheetComponent.ask(modal, false, props),
      ).toBeFalse();
    });
  });

  describe('a value', () => {
    it('applies a number set with the stepper, and 0 for off', async () => {
      const { fixture, element } = await render(SrValueSheetComponent, {
        title: 'Stop volume',
        field: {
          kind: 'number',
          value: 36,
          bounds: { min: 0, max: 300, step: 1 },
          unit: 'ml',
          unitName: 'millilitres',
          canSwitchOff: true,
        },
        note: 'A note',
      });
      expect(textOf(element.querySelector('.sr-note'))).toBe('A note');

      element
        .querySelector<HTMLButtonElement>('app-stepper button:last-of-type')
        .click();
      await fixture.whenStable();
      buttons(element, 'Apply').click();
      expect(dismiss).toHaveBeenCalledWith(37, SR_APPLY);

      element
        .querySelector<HTMLButtonElement>('app-stepper .switch-off')
        .click();
      await fixture.whenStable();
      buttons(element, 'Apply').click();
      expect(dismiss).toHaveBeenCalledWith(0, SR_APPLY);
    });

    it('starts an off value in the middle and keeps a name from being blank', async () => {
      const { fixture, element } = await render(SrValueSheetComponent, {
        title: 'Name',
        field: { kind: 'text', value: ' Turbo ', maxLength: 32 },
      });
      buttons(element, 'Apply').click();
      expect(dismiss).toHaveBeenCalledWith('Turbo', SR_APPLY);

      const input = element.querySelector('ion-input');
      input.dispatchEvent(
        new CustomEvent('ionInput', { detail: { value: '  ' } }),
      );
      await fixture.whenStable();
      expect(
        (buttons(element, 'Apply') as HTMLIonButtonElement).disabled,
      ).toBeTrue();
      buttons(element, 'Close').click();
      expect(dismiss).toHaveBeenCalledWith(undefined, 'cancel');

      const off = await render(SrValueSheetComponent, {
        title: 'Max',
        field: {
          kind: 'number',
          value: 0,
          bounds: { min: 0, max: 180, step: 1 },
          unit: 's',
          unitName: 'seconds',
          canSwitchOff: true,
        },
      });
      expect(
        off.element.querySelector<HTMLInputElement>('app-stepper input').value,
      ).toBe('Off');
    });
  });

  describe('an end condition', () => {
    it('starts a new one with the usual value of its kind', async () => {
      const { fixture, element } = await render(SrExitSheetComponent, {});
      expect(buttons(element, 'Delete')).toBeUndefined();

      const group = element.querySelector('ion-radio-group');
      group.dispatchEvent(
        new CustomEvent('ionChange', { detail: { value: 9 } }),
      );
      await fixture.whenStable();
      expect(
        element.querySelector<HTMLInputElement>('app-stepper input').value,
      ).toBe('36');
      buttons(element, 'Apply').click();
      expect(dismiss).toHaveBeenCalledWith({ kind: 9, raw: 360 }, SR_APPLY);
    });

    it('edits or deletes one that exists', async () => {
      const { fixture, element } = await render(SrExitSheetComponent, {
        exit: { kind: 4, raw: 40 },
      });
      element.querySelector<HTMLButtonElement>('app-stepper button').click();
      await fixture.whenStable();
      buttons(element, 'Apply').click();
      expect(dismiss).toHaveBeenCalledWith({ kind: 4, raw: 39 }, SR_APPLY);

      buttons(element, 'Delete').click();
      expect(dismiss).toHaveBeenCalledWith(undefined, SR_DELETE);
      buttons(element, 'Close').click();
      expect(dismiss).toHaveBeenCalledWith(undefined, 'cancel');
    });
  });

  describe('a stage', () => {
    const profile = sanremoTestProfile();

    it('changes mode, course, ramp and limit and applies the stage', async () => {
      const { fixture, element } = await render(SrStageSheetComponent, {
        stage: profile.stages[0],
        index: 0,
        count: 2,
        language: 'en',
      });
      expect(textOf(element.querySelector('h1'))).toBe('Stage 1');
      // No own temperature on the first stage.
      expect(element.querySelector('ion-toggle')).toBeNull();

      element
        .querySelector('ion-radio-group')
        .dispatchEvent(new CustomEvent('ionChange', { detail: { value: 1 } }));
      await fixture.whenStable();
      element.querySelector<HTMLButtonElement>('app-segment button').click();
      await fixture.whenStable();
      expect(element.querySelectorAll('app-stepper').length).toBe(2);

      buttons(element, 'Apply').click();
      const stage = dismiss.calls.mostRecent().args[0];
      expect(stage).toEqual(
        jasmine.objectContaining({ mode: 1, shape: 0, limit: 0 }),
      );
      buttons(element, 'Delete stage').click();
      expect(dismiss).toHaveBeenCalledWith(undefined, SR_DELETE);
    });

    it('shows water and pause instead of the course in a pulse stage', async () => {
      const { fixture, element } = await render(SrStageSheetComponent, {
        stage: profile.stages[0],
        index: 0,
        count: 2,
        language: 'en',
      });
      element
        .querySelector('ion-radio-group')
        .dispatchEvent(new CustomEvent('ionChange', { detail: { value: 3 } }));
      await fixture.whenStable();

      expect(element.querySelector('app-segment')).toBeNull();
      expect(
        [...element.querySelectorAll('.bq-stepper-label')].map(textOf),
      ).toEqual(['Target', 'Water for', 'Pause', 'Pressure at most']);
      expect(element.textContent).toContain('YOUmod Power 12.53');

      buttons(element, 'Apply').click();
      expect(dismiss.calls.mostRecent().args[0]).toEqual(
        jasmine.objectContaining({ mode: 3, shape: 10, ramp: 30, limit: 0 }),
      );
    });

    it('switches the own temperature of a later stage and edits its end conditions', async () => {
      const modals: FakeModals = bed.modals;
      const { fixture, element } = await render(SrStageSheetComponent, {
        stage: profile.stages[1],
        index: 1,
        count: 1,
        language: 'en',
      });
      expect(buttons(element, 'Delete stage')).toBeUndefined();
      const exitRows = [...element.querySelectorAll('ion-item[aria-haspopup]')];
      expect(textOf(exitRows[0])).toContain('Flow below, below 1.0 ml/s');

      element
        .querySelector('ion-toggle')
        .dispatchEvent(
          new CustomEvent('ionChange', { detail: { checked: false } }),
        );
      await fixture.whenStable();

      modals.results.push({ role: SR_APPLY, data: { kind: 1, raw: 50 } });
      (exitRows[1] as HTMLElement).click();
      await fixture.whenStable();
      modals.results.push({ role: SR_DELETE });
      element.querySelector<HTMLElement>('ion-item[aria-haspopup]').click();
      await fixture.whenStable();
      await fixture.whenStable();

      buttons(element, 'Apply').click();
      const stage = dismiss.calls.mostRecent().args[0];
      expect(stage.opt16).toBe(0);
      expect(stage.exits).toEqual([
        { kind: 1, raw: 50 },
        { kind: 0, raw: 0 },
        { kind: 0, raw: 0 },
      ]);
    });
  });

  describe('sharing', () => {
    it('draws the QR code and shares, copies or saves the link', async () => {
      share.shareLink.and.resolveTo(false);
      share.shareFile.and.resolveTo(true);
      const { fixture, element } = await render(SrShareSheetComponent, {
        recipe: RECIPE,
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
      await fixture.whenStable();
      const link = sanremoProfileLink(encodeYmr1(RECIPE));

      expect(element.querySelector('img').getAttribute('alt')).toBe(
        'QR code with the link to the profile Blooming 18 g',
      );
      expect(element.querySelector('img').getAttribute('src')).toMatch(
        /^data:image\/png/,
      );
      expect(textOf(element.querySelector('.sr-text'))).toBe(
        'Blooming 18 g · 2 stages',
      );

      buttons(element, 'Share link').click();
      await fixture.whenStable();
      expect(share.shareLink).toHaveBeenCalledOnceWith(link);
      expect(bed.toast.showErrorToast).toHaveBeenCalledWith(
        'SANREMO_PROFILE_SHARE_FAILED',
      );

      buttons(element, 'Copy link').click();
      expect(copyToClipboard).toHaveBeenCalledWith(link);

      buttons(element, 'Save as file').click();
      await fixture.whenStable();
      const [name, data] = share.shareFile.calls.mostRecent().args;
      expect(name).toBe('Blooming 18 g');
      const json = new TextDecoder().decode(
        Uint8Array.from(atob(data.split(',')[1]), (c) => c.charCodeAt(0)),
      );
      expect(JSON.parse(json)).toEqual(jasmine.objectContaining({ link }));
    });

    it('links and saves only the fields the note names, never author or notes', async () => {
      share.shareLink.and.resolveTo(true);
      share.shareFile.and.resolveTo(true);
      const { fixture, element } = await render(SrShareSheetComponent, {
        recipe: {
          ...RECIPE,
          author: 'Anna Example',
          notes: 'For Max, tastes like the cafe on Main Street.',
          brewTempC: 93.5,
        },
      });

      buttons(element, 'Share link').click();
      await fixture.whenStable();
      const read = readSanremoLink(share.shareLink.calls.mostRecent().args[0]);

      expect(read.ok && read.recipe).toEqual(
        jasmine.objectContaining({
          name: 'Blooming 18 g',
          author: '',
          notes: '',
          doseGrams: 18,
          brewTempC: 93.5,
        }),
      );
      const shared = share.shareLink.calls.mostRecent().args[0];
      buttons(element, 'Copy link').click();
      expect(copyToClipboard.calls.mostRecent().args[0]).toBe(shared);
      buttons(element, 'Save as file').click();
      await fixture.whenStable();
      const data = share.shareFile.calls.mostRecent().args[1];
      const json = new TextDecoder().decode(
        Uint8Array.from(atob(data.split(',')[1]), (c) => c.charCodeAt(0)),
      );
      expect(JSON.parse(json).link).toBe(shared);
      expect(textOf(element.querySelector('.sr-note'))).toBe(
        'The link holds the name, dose, brew temperature and stages – no notes, device or personal data.',
      );
    });
  });

  describe('a profile from a link', () => {
    it('shows name, stages and what saving changes, and saves only with Save', async () => {
      const reading = readSanremoLink(
        sanremoProfileLink(
          encodeYmr1({ ...RECIPE, profile: { ...RECIPE.profile, pmax: 100 } }),
        ),
      );
      const { element } = await render(SrImportSheetComponent, {
        reading,
        savedName: 'Blooming 18 g (2)',
        language: 'en',
      });

      expect(textOf(element.querySelector('h1'))).toBe('Profile from link');
      expect(textOf(element.querySelector('.sr-text'))).toMatch(
        /^Blooming 18 g · 2 stages · \d+ s$/,
      );
      expect(element.querySelectorAll('.sr-gap ion-item').length).toBe(2);
      const notes = [...element.querySelectorAll('.sr-note')].map(textOf);
      expect(notes[0]).toBe(
        'The link holds a pressure ceiling of 10 bar; 9 bar is saved.',
      );
      expect(notes[1]).toContain('“Blooming 18 g (2)”');
      expect(element.querySelector('[data-sr-focus]').textContent).toContain(
        'Save',
      );
      buttons(element, 'Save').click();
      expect(dismiss).toHaveBeenCalledWith(undefined, SR_APPLY);
    });

    it('says that a damaged link saved nothing', async () => {
      const { fixture, element } = await render(SrImportSheetComponent, {
        reading: { ok: false, error: 'CHECKSUM' },
        language: 'en',
      });
      expect(textOf(element.querySelector('h1'))).toBe('Link damaged');
      expect(textOf(element.querySelector('.sr-text'))).toBe(
        'The link is incomplete or was changed; the checksum does not match. Ask for it to be sent once more. Nothing was saved.',
      );
      fixture.componentRef.setInput('reading', { ok: false, error: 'MAGIC' });
      fixture.componentRef.setInput('source', 'file');
      await fixture.whenStable();
      expect(textOf(element.querySelector('.sr-text'))).toContain(
        'Nothing was saved.',
      );
      buttons(element, 'Close').click();
      expect(dismiss).toHaveBeenCalledWith(undefined, 'cancel');
    });
  });
});
