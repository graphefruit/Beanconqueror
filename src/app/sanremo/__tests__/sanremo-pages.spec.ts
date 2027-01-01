import './load-first';

import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';

import { FilePickerWeb } from '@capawesome/capacitor-file-picker/dist/esm/web';

import { ActionsPopoverComponent } from '../../../components/actions-popover/actions-popover.component';
import { ChoiceSheetComponent } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { UIAlert } from '../../../services/uiAlert';
import {
  encodeYmr1,
  sanremoProfileLink,
} from '../../../stores/sanremo/profile-share';
import {
  ownEntry,
  RECIPE,
  SanremoTestBed,
  setUpSanremo,
  slotEntry,
  textOf,
} from '../../../test-utils/sanremo-testing';
import { SanremoLibraryPage } from '../sanremo-library.page';
import { SanremoProfileLinks } from '../sanremo-profile-links.service';
import { SanremoProfilePage } from '../sanremo-profile.page';
import { SanremoProfilesPage } from '../sanremo-profiles.page';
import { SrConfirmSheetComponent } from '../sr-confirm-sheet.component';
import { SrShareSheetComponent } from '../sr-share-sheet.component';
import { SR_APPLY, SR_DELETE } from '../sr-sheet';
import { SrStageSheetComponent } from '../sr-stage-sheet.component';
import { SrUploadSheetComponent } from '../sr-upload-sheet.component';
import { SrValueSheetComponent } from '../sr-value-sheet.component';

function route(params: Record<string, string>) {
  return {
    provide: ActivatedRoute,
    useValue: { snapshot: { paramMap: convertToParamMap(params) } },
  };
}

async function render<T>(page: Type<T>) {
  const fixture = TestBed.createComponent(page);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  const item = (text: string) =>
    [
      ...element.querySelectorAll<HTMLElement>(
        'app-open-row button, .keys button, ion-button',
      ),
    ].find(
      (one) =>
        textOf(one).startsWith(text) || one.getAttribute('aria-label') === text,
    );
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  return { fixture, element, item, settle };
}

let lastPath: () => string[];

const lines = (element: HTMLElement, selector: string) =>
  [...element.querySelectorAll(selector)].map(textOf);

describe('Sanremo profile pages', () => {
  let bed: SanremoTestBed;
  lastPath = () =>
    bed.nav.navigateForward.calls.mostRecent().args[0] as string[];
  const links = { preview: jasmine.createSpy('preview') };

  describe('the list', () => {
    beforeEach(() => {
      links.preview.calls.reset();
      bed = setUpSanremo([
        route({ uuid: 'you' }),
        { provide: SanremoProfileLinks, useValue: links },
      ]);
      bed.store.profiles.set([
        ownEntry('own'),
        ownEntry('lever', { ...RECIPE, name: 'Lever 2026' }),
      ]);
      bed.store.slots.set([
        slotEntry({ slot: 11, profile: 'own', data: 'old' }),
        slotEntry({ slot: 5, profile: 'lever', name: 'Lever 2026' }),
      ]);
    });

    it('shows own, built-in and library profiles with their places', async () => {
      const { element } = await render(SanremoProfilesPage);

      expect(lines(element, 'h2 > [aria-hidden=true]:not(ion-icon)')).toEqual([
        'Own · 2',
        'Built in · 11',
        'Library · 47',
      ]);
      expect(lines(element, 'h2 .visually-hidden')).toEqual([
        'Own, 2 profiles',
        'Built in, 11 profiles',
        'Library, 47 profiles',
      ]);
      const rows = lines(element, 'app-open-row .row');
      expect(rows).toContain(
        'Blooming 18 g 2 stages · Flow · on slot 12 · changed since it was loaded',
      );
      expect(rows).toContain(
        'Lever 2026 2 stages · Flow · on P2 · changed since it was loaded',
      );
      expect(rows).toContain('Damian LRv3 8 stages · on P1');

      expect(rows).toContain('All 11 built-in profiles');
      expect(rows).toContain('Meticulous 11 profiles');
      expect(textOf(element.querySelector('p.sr-note'))).toContain(
        'Shipped: 11 built-in and 47 from the YOUmod library',
      );
    });

    it('opens profiles and groups, finds by name and sorts by name', async () => {
      const { fixture, element, item, settle } =
        await render(SanremoProfilesPage);

      item('Blooming 18 g').click();
      expect(bed.nav.navigateForward).toHaveBeenCalledWith([
        '/home/profile/preparations',
        'you',
        'sanremo',
        'profiles',
        'own',
      ]);
      item('Meticulous').click();
      expect(bed.nav.navigateForward.calls.mostRecent().args[0]).toEqual([
        '/home/profile/preparations',
        'you',
        'sanremo',
        'profiles',
        'library',
        'meticulous',
      ]);
      item('All 11 built-in profiles').click();
      expect(lastPath().at(-1)).toBe('builtin');

      element
        .querySelector('ion-searchbar')
        .dispatchEvent(
          new CustomEvent('ionInput', { detail: { value: 'lever' } }),
        );
      await fixture.whenStable();
      expect(textOf(element.querySelector('h2 .visually-hidden'))).toMatch(
        /^Found, \d+ profiles$/,
      );
      expect(lines(element, 'app-open-row')).toContain('Lever 2026');
      element
        .querySelector('ion-searchbar')
        .dispatchEvent(
          new CustomEvent('ionInput', { detail: { value: 'zzz' } }),
        );
      await fixture.whenStable();
      expect(textOf(element.querySelector('p.note'))).toBe(
        'No profile has this in its name.',
      );
      element
        .querySelector('ion-searchbar')
        .dispatchEvent(
          new CustomEvent('ionInput', { detail: { value: null } }),
        );
      await fixture.whenStable();

      bed.modals.results.push({ data: 'name', role: 'choose' });
      element.querySelector<HTMLElement>('.sort').click();
      await settle();
      expect(bed.modals.propsOf(ChoiceSheetComponent).value).toBe('group');
      expect(textOf(element.querySelector('.sort'))).toBe('Sort: Name');
      expect(lines(element.querySelector('app-detail-group'), '.name')).toEqual(
        ['Blooming 18 g', 'Lever 2026'],
      );
      item('Back to Sanremo YOU');
    });

    it('adds a new profile and opens it', async () => {
      const { item, settle } = await render(SanremoProfilesPage);

      item('New profile').click();
      await settle();

      expect(bed.commands.addRecipe.calls.argsFor(0)[0].name).toBe(
        'New profile',
      );
      expect(lastPath().at(-1)).toBe('new');
    });

    it('imports a file through the preview and opens what was saved', async () => {
      const link = sanremoProfileLink(encodeYmr1(RECIPE));
      const pick = spyOn(FilePickerWeb.prototype, 'pickFiles').and.resolveTo({
        files: [
          {
            name: 'p.json',
            mimeType: 'application/json',
            size: 1,
            data: btoa(link),
          },
        ],
      });
      links.preview.and.resolveTo('imported');
      const { item, settle } = await render(SanremoProfilesPage);

      item('Import from file').click();
      await settle();
      await settle();

      expect(links.preview).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ ok: true }),
        'file',
      );
      expect(lastPath().at(-1)).toBe('imported');

      pick.and.rejectWith(new Error('pickFiles canceled.'));
      item('Import from file').click();
      await settle();
      expect(links.preview).toHaveBeenCalledTimes(1);
    });
  });

  describe('a group of the library', () => {
    it('lists its profiles with their tags', async () => {
      bed = setUpSanremo([route({ uuid: 'you', group: 'meticulous' })]);
      const { element, item } = await render(SanremoLibraryPage);

      expect(textOf(element.querySelector('h1'))).toBe('Meticulous');
      expect(textOf(element.querySelector('p.sr-note'))).toMatch(
        /^11 profiles from the YOUmod library/,
      );
      expect(lines(element, 'app-open-row .line')).toContain(
        'Med-Dark · Lever · 1:2 · 8 stages',
      );
      item('Substance').click();
      expect(lastPath().at(-1)).toBe('preset-0');
      // Back leads to the list of profiles, whatever was open before.
      element.querySelector<HTMLElement>('app-header .back').click();
      expect(bed.nav.navigateBack).toHaveBeenCalledWith([
        '/home/profile/preparations',
        'you',
        'sanremo',
        'profiles',
      ]);
      expect(bed.nav.back).not.toHaveBeenCalled();
    });

    it('names the built-in profiles', async () => {
      bed = setUpSanremo([route({ uuid: 'you', group: 'builtin' })]);
      const { element } = await render(SanremoLibraryPage);

      expect(textOf(element.querySelector('h1'))).toBe('Built in');
      expect(textOf(element.querySelector('p.sr-note'))).toMatch(
        /^The 11 profiles built into the firmware/,
      );
    });
  });

  describe('a profile', () => {
    async function open(id: string) {
      bed = setUpSanremo([route({ uuid: 'you', profile: id })]);
      bed.store.profiles.set([ownEntry('own')]);
      bed.store.slots.set([
        slotEntry({ slot: 0, profile: 'own', data: 'old' }),
      ]);
      return render(SanremoProfilePage);
    }

    it('shows an own profile with its place, values and stages', async () => {
      const { element } = await open('own');

      expect(textOf(element.querySelector('h1'))).toBe('Blooming 18 g');
      expect(element.querySelector('app-sr-profile-curve')).not.toBeNull();
      expect(textOf(element.querySelector('.info'))).toBe(
        'On the machine: P1 · slot 1 changed since it was loaded',
      );
      expect(lines(element, 'app-open-row .visually-hidden')).toEqual([
        'Name, Blooming 18 g',
        'Stop volume, 36 ml',
        'Maximum time, 120 s',
        'Pressure ceiling, 9.0 bar · at most 9 bar',
        'Target weight, 36.0 g · needs a scale on the machine',
        'Stage 1, Pressure 9.0 bar, linear 4 s · at most 4.0 ml/s · until 30 s or 36 ml',
        'Stage 2, Flow 2.0 ml/s, 93.0 °C · until below 1.0 ml/s',
      ]);
      // What holds for each profile is said in the sheet of the value.
      expect(textOf(element.querySelector('#sanremo-field-pmax .shown'))).toBe(
        'Pressure ceiling 9.0 bar',
      );
      expect(lines(element, 'app-open-row .adds .line')).toEqual(['2 of 12']);

      // "Profiles" leads to the list, also when the page was opened from elsewhere.
      element.querySelector<HTMLElement>('app-header .back').click();
      expect(bed.nav.navigateBack).toHaveBeenCalledWith([
        '/home/profile/preparations',
        'you',
        'sanremo',
        'profiles',
      ]);
      expect(bed.nav.back).not.toHaveBeenCalled();
    });

    it('edits a value and the name through their sheet, one save each', async () => {
      const { item, settle } = await open('own');

      bed.modals.results.push({ data: 60, role: SR_APPLY });
      item('Maximum time').click();
      await settle();
      expect(bed.modals.propsOf(SrValueSheetComponent).field).toEqual(
        jasmine.objectContaining({ kind: 'number', value: 120 }),
      );
      expect(bed.commands.saveRecipe.calls.argsFor(0)[1].profile.maxTime).toBe(
        600,
      );

      bed.modals.results.push({ data: 'Turbo', role: SR_APPLY });
      item('Name').click();
      await settle();
      expect(bed.commands.saveRecipe.calls.argsFor(1)[1].name).toBe('Turbo');

      bed.modals.results.push({ role: 'cancel' });
      item('Pressure ceiling').click();
      await settle();
      expect(bed.modals.propsOf(SrValueSheetComponent).note).toBe(
        'BeanConqueror loads profiles up to 9 bar.',
      );
      expect(bed.commands.saveRecipe).toHaveBeenCalledTimes(2);
    });

    it('says once when a change could not be saved, and opens no new stage then', async () => {
      const { item, settle } = await open('own');
      const showMessage = spyOn(
        TestBed.inject(UIAlert),
        'showMessage',
      ).and.resolveTo();
      bed.commands.saveRecipe.and.resolveTo(false);

      bed.modals.results.push({ data: 60, role: SR_APPLY });
      item('Maximum time').click();
      await settle();
      expect(showMessage).toHaveBeenCalledTimes(1);
      expect(showMessage.calls.mostRecent().args[0]).toBe(
        'STORAGE_SAVE_FAILED',
      );

      item('Add stage').click();
      await settle();
      await settle();
      expect(showMessage).toHaveBeenCalledTimes(2);
      expect(bed.modals.propsOf(SrStageSheetComponent)).toBeUndefined();
    });

    it('edits, deletes and adds stages', async () => {
      const { element, item, settle } = await open('own');
      const stages = () => [
        ...element.querySelectorAll<HTMLElement>(
          '[id^=sanremo-stage-]:not(.adds)',
        ),
      ];

      bed.modals.results.push({
        data: { ...RECIPE.profile.stages[1], target: 30 },
        role: SR_APPLY,
      });
      stages()[1].click();
      await settle();
      expect(bed.modals.propsOf(SrStageSheetComponent).index).toBe(1);
      expect(
        bed.commands.saveRecipe.calls.argsFor(0)[1].profile.stages[1].target,
      ).toBe(30);

      bed.modals.results.push({ role: SR_DELETE });
      stages()[0].click();
      await settle();
      expect(
        bed.commands.saveRecipe.calls.argsFor(1)[1].profile.stages.length,
      ).toBe(1);

      bed.modals.results.push({ role: 'cancel' });
      item('Add stage').click();
      await settle();
      await settle();
      expect(
        bed.commands.saveRecipe.calls.argsFor(2)[1].profile.stages.length,
      ).toBe(3);
      expect(bed.modals.propsOf(SrStageSheetComponent).index).toBe(2);
    });

    it('shares, loads onto the machine once detected, and hides loading before', async () => {
      const { fixture, element, settle } = await open('own');
      const foot = () => element.querySelector('ion-footer');
      const note = () => textOf(element.querySelector('p.sr-note'));
      const waits = 'That works once the machine has reported YOUmod.';
      expect(note()).not.toContain(waits);

      element
        .querySelector<HTMLElement>('app-header ion-button:not(.back)')
        .click();
      await settle();
      expect(bed.modals.propsOf(SrShareSheetComponent).recipe).toEqual(
        jasmine.objectContaining({ name: 'Blooming 18 g' }),
      );

      foot().querySelector<HTMLElement>('ion-button').click();
      await settle();
      expect(bed.modals.propsOf(SrUploadSheetComponent)).toEqual(
        jasmine.objectContaining({
          machineUuid: 'you',
          profileId: 'own',
          name: 'Blooming 18 g',
        }),
      );

      bed.detected.set(false);
      await fixture.whenStable();
      expect(foot()).toBeNull();
      expect(note()).toContain(waits);
    });

    it('duplicates and deletes from its menu, with the question and Undo', async () => {
      const { element, settle } = await open('own');
      const pick = spyOn(ActionsPopoverComponent, 'pick').and.resolveTo(
        'duplicate',
      );
      const more = element.querySelectorAll<HTMLElement>(
        'app-header ion-button:not(.back)',
      )[1];

      more.click();
      await settle();
      expect(bed.commands.duplicate).toHaveBeenCalledOnceWith('own');
      expect(lastPath().at(-1)).toBe('dup');

      pick.and.resolveTo('delete');
      bed.modals.results.push({ role: 'cancel' });
      more.click();
      await settle();
      expect(bed.commands.remove).not.toHaveBeenCalled();
      expect(bed.modals.propsOf(SrConfirmSheetComponent).title).toBe(
        'Delete “Blooming 18 g”?',
      );

      const removed = bed.store.profiles()[0];
      bed.commands.remove.and.resolveTo(removed);
      bed.toast.showUndoToast.and.resolveTo(true);
      bed.modals.results.push({ role: SR_APPLY });
      more.click();
      await settle();
      await settle();
      expect(bed.commands.remove).toHaveBeenCalledOnceWith('own');
      expect(bed.toast.showUndoToast).toHaveBeenCalledWith(
        'SANREMO_PROFILE_DELETED',
        {
          name: 'Blooming 18 g',
        },
      );
      expect(bed.commands.restore).toHaveBeenCalledOnceWith(removed);

      bed.store.profiles.set([]);
      await settle();
      expect(bed.nav.navigateBack).toHaveBeenCalledWith([
        '/home/profile/preparations',
        'you',
        'sanremo',
        'profiles',
      ]);
      expect(bed.nav.back).not.toHaveBeenCalled();
    });

    it('names a damaged profile and still lets it be deleted', async () => {
      bed = setUpSanremo([route({ uuid: 'you', profile: 'own' })]);
      bed.store.profiles.set([{ ...ownEntry('own'), data: 'AAAA' }]);
      const { element, settle } = await render(SanremoProfilePage);

      expect(textOf(element.querySelector('ion-content'))).toContain(
        'This profile cannot be read',
      );
      spyOn(ActionsPopoverComponent, 'pick').and.resolveTo('delete');
      bed.commands.remove.and.resolveTo(bed.store.profiles()[0]);
      bed.toast.showUndoToast.and.resolveTo(false);
      bed.modals.results.push({ role: SR_APPLY });
      // Nothing to share: the menu is the only button of the head.
      const head = element.querySelectorAll<HTMLElement>(
        'app-header ion-button:not(.back)',
      );
      expect(head.length).toBe(1);
      head[0].click();
      await settle();
      await settle();
      expect(bed.commands.remove).toHaveBeenCalledOnceWith('own');

      bed.store.profiles.set([]);
      await settle();
      expect(bed.nav.navigateBack).toHaveBeenCalledWith([
        '/home/profile/preparations',
        'you',
        'sanremo',
        'profiles',
      ]);
      expect(bed.nav.back).not.toHaveBeenCalled();
    });

    it('shows a shipped profile to read and copies it as own', async () => {
      const { element, item, settle } = await open('preset-2');

      expect(textOf(element.querySelector('h1'))).toBe("Damian's LRv3");
      expect(element.querySelectorAll('app-open-row button').length).toBe(0);
      expect(lines(element, 'app-open-row .visually-hidden')).toContain(
        'Pressure ceiling, 9.0 bar · ceiling 10 bar, saved as 9 bar',
      );
      expect(
        element.querySelectorAll('app-header ion-button:not(.back)').length,
      ).toBe(1);

      item('Save as own').click();
      await settle();
      expect(bed.commands.copyShipped.calls.argsFor(0)[0].id).toBe('preset-2');
      expect(lastPath().at(-1)).toBe('copy');
    });

    it('shows a built-in profile on its slot', async () => {
      const { element } = await open('builtin-5');

      expect(textOf(element.querySelector('.info'))).toBe(
        'On the machine: P2 · slot 6',
      );
    });
  });
});
