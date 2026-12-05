import './load-first';

import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { sanremoTestProfile } from '../../../stores/sanremo/__tests__/sanremo-test-profiles';
import {
  dismissed,
  FakeModals,
  inModal,
  setUpSanremo,
  textOf,
} from '../../../test-utils/sanremo-testing';
import {
  sanremoLibraryPath,
  sanremoProfilePath,
  sanremoProfilesPath,
} from '../sanremo-paths';
import { SrPageHeadComponent } from '../sr-page-head.component';
import { SrProfileCurveComponent } from '../sr-profile-curve.component';
import { closeSrSheet, openSrSheet, SR_APPLY } from '../sr-sheet';
import { appLanguage, srLine, srText } from '../sr-text';

describe('Sanremo profile screens: shared parts', () => {
  let modals: FakeModals;

  beforeEach(() => {
    ({ modals } = setUpSanremo());
  });

  it('translates texts whose values are texts themselves', () => {
    const translate = TestBed.inject(TranslateService);
    const text = {
      key: 'SANREMO_PROFILE_STAGE_SAID',
      params: {
        n: 2,
        mode: { key: 'SANREMO_PROFILE_MODE_FLOW' },
        value: '2.0',
        unit: 'ml/s',
      },
    };

    expect(srText(translate, text)).toBe('Stage 2, Flow 2.0 ml/s');
    expect(
      srLine(translate, [
        { key: 'SANREMO_PROFILE_STAGE_SOAK' },
        { key: 'SANREMO_PROFILE_OFF' },
      ]),
    ).toBe('soak · off');
  });

  it('follows the language of the app', () => {
    const language = TestBed.runInInjectionContext(() => appLanguage());
    expect(language()).toBe('en');

    TestBed.inject(TranslateService).use('de');
    expect(language()).toBe('de');
  });

  it('builds the paths of the profile screens', () => {
    expect(sanremoProfilesPath('m')).toEqual([
      '/home/profile/preparations',
      'm',
      'sanremo',
      'profiles',
    ]);
    expect(sanremoProfilePath('m', 'p').at(-1)).toBe('p');
    expect(sanremoLibraryPath('m', 'lever').slice(-2)).toEqual([
      'library',
      'lever',
    ]);
  });

  it('opens a sheet named by its title and resolves how it closed', async () => {
    modals.results.push({ data: 4, role: SR_APPLY });

    const result = await openSrSheet(
      TestBed.inject(ModalController),
      false,
      SrPageHeadComponent,
      { back: 'x' },
      'Title',
      { canDismiss: () => Promise.resolve(true) },
    );

    expect(result).toEqual({ data: 4, role: SR_APPLY });
    expect(modals.created[0]).toEqual(
      jasmine.objectContaining({
        cssClass: 'bq-sheet',
        breakpoints: [0, 1],
        htmlAttributes: { 'aria-label': 'Title' },
      }),
    );
    expect(modals.created[0].canDismiss).toEqual(jasmine.any(Function));

    await openSrSheet(
      TestBed.inject(ModalController),
      true,
      SrPageHeadComponent,
      {},
      'Tablet',
    );
    expect(modals.created[1].breakpoints).toBeUndefined();
  });

  it('closes the sheet an element sits in', async () => {
    const button = document.createElement('button');
    inModal(button);
    dismissed.calls.reset();

    await closeSrSheet(button, 3, SR_APPLY);
    await closeSrSheet(button);
    await closeSrSheet(document.createElement('button'));

    expect(dismissed.calls.allArgs()).toEqual([
      [3, SR_APPLY],
      [undefined, 'cancel'],
    ]);
  });

  it('leads back with the name of the page before', async () => {
    const fixture = TestBed.createComponent(SrPageHeadComponent);
    fixture.componentRef.setInput('back', 'Profiles');
    let left = 0;
    fixture.componentInstance.leave.subscribe(() => left++);
    await fixture.whenStable();
    const button = (fixture.nativeElement as HTMLElement).querySelector(
      'button',
    );

    expect(button.getAttribute('aria-label')).toBe('Back to Profiles');
    expect(textOf(button)).toBe('Profiles');
    button.click();
    expect(left).toBe(1);
  });

  it('draws the preview as one image with a text alternative', async () => {
    const fixture = TestBed.createComponent(SrProfileCurveComponent);
    fixture.componentRef.setInput('profile', sanremoTestProfile());
    fixture.componentRef.setInput('language', 'en');
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('svg').getAttribute('aria-label')).toMatch(
      /^Preview: pressure up to [\d.]+ bar, flow up to [\d.]+ ml\/s, ends after \d+ seconds$/,
    );
    expect(element.querySelector('path.pressure').getAttribute('d')).toMatch(
      /^M0\.0 100\.0 L/,
    );
    expect(textOf(element.querySelector('.legend'))).toMatch(
      /^Pressure 0–9 bar ?Flow 0–8 ml\/s · 0–\d+ s$/,
    );
  });
});
