import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import en from '../../../../assets/i18n/en.json';
import { Settings } from '../../../../classes/settings/settings';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { UIAlert } from '../../../../services/uiAlert';
import { UILog } from '../../../../services/uiLog';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { PreparationCommands } from '../../../../stores/preparations/preparation-commands';
import { SettingsCommands } from '../../../../stores/settings/settings-commands';
import {
  SettingsPatch,
  withPatch,
} from '../../../../stores/settings/settings-rules';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { SettingsSectionsComponent } from '../settings-sections.component';

describe('SettingsSectionsComponent', () => {
  const stored = signal<DeepReadonly<ISettings>>(new Settings());
  let saves: boolean;
  let change: jasmine.Spy<(patch: SettingsPatch) => Promise<boolean>>;
  let recordField: jasmine.Spy<(field: string) => Promise<boolean>>;
  let showLoadingSpinner: jasmine.Spy;
  let hideLoadingSpinner: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let logError: jasmine.Spy;

  beforeEach(() => {
    stored.set(JSON.parse(JSON.stringify(new Settings())) as ISettings);
    saves = true;
    change = jasmine.createSpy('change').and.callFake((patch) => {
      if (saves) {
        stored.set(withPatch(stored(), patch));
      }
      return Promise.resolve(saves);
    });
    recordField = jasmine.createSpy('recordField').and.resolveTo(true);
    showLoadingSpinner = jasmine
      .createSpy('showLoadingSpinner')
      .and.resolveTo();
    hideLoadingSpinner = jasmine
      .createSpy('hideLoadingSpinner')
      .and.resolveTo();
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    logError = jasmine.createSpy('error');

    // The template only renders the page's fields; e2e/profile-hub.spec.ts checks
    // the rendered switches in the browser.
    TestBed.overrideTemplate(SettingsSectionsComponent, '');
    TestBed.configureTestingModule({
      providers: [
        { provide: SettingsStore, useValue: { settings: stored } },
        { provide: SettingsCommands, useValue: { change } },
        { provide: PreparationCommands, useValue: { recordField } },
        {
          provide: UIAlert,
          useValue: { showLoadingSpinner, hideLoadingSpinner, showMessage },
        },
        { provide: UILog, useValue: { error: logError } },
      ],
    });
  });

  function open(): SettingsSectionsComponent {
    const fixture = TestBed.createComponent(SettingsSectionsComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  it('offers roasting, water and graphs, but no switch for the grinders', () => {
    expect(open().sections.map((section) => section.field)).toEqual([
      'show_roasting_section',
      'show_water_section',
      'show_graph_section',
    ]);
  });

  it('only uses texts that exist in English', () => {
    const texts: Record<string, unknown> = en;
    for (const section of open().sections) {
      for (const key of [section.title, section.description]) {
        expect(typeof texts[key])
          .withContext(key)
          .toBe('string');
      }
    }
  });

  it('saves a section switched on and off and shows the stored state', async () => {
    const page = open();

    await page.toggle('show_roasting_section', true);
    expect(page.settings().show_roasting_section).toBeTrue();

    await page.toggle('show_graph_section', true);
    await page.toggle('show_graph_section', false);
    expect(page.settings().show_graph_section).toBeFalse();
    expect(change.calls.allArgs()).toEqual([
      [{ show_roasting_section: true }],
      [{ show_graph_section: true }],
      [{ show_graph_section: false }],
    ]);
    expect(recordField).not.toHaveBeenCalled();
    expect(showLoadingSpinner).not.toHaveBeenCalled();
  });

  it('records the water in the brew parameters with the switch, then in every method', async () => {
    const page = open();

    await page.toggle('show_water_section', true);

    expect(change.calls.allArgs()).toEqual([
      [{ show_water_section: true, manage_parameters: { water: true } }],
    ]);
    expect(recordField).toHaveBeenCalledOnceWith('water');
    expect(page.settings().show_water_section).toBeTrue();
    expect(hideLoadingSpinner).toHaveBeenCalled();
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('puts the focus back on the switch once the spinner is gone', async () => {
    TestBed.overrideTemplate(
      SettingsSectionsComponent,
      '<button id="sections.water"></button>',
    );
    const fixture = TestBed.createComponent(SettingsSectionsComponent);
    const host = fixture.nativeElement as HTMLElement;
    document.body.append(host);
    fixture.autoDetectChanges();
    hideLoadingSpinner.and.callFake(() => {
      (document.activeElement as HTMLElement).blur();
      return Promise.resolve();
    });
    host.querySelector('button').focus();

    await fixture.componentInstance.toggle('show_water_section', true);
    await fixture.whenStable();

    expect(document.activeElement).toBe(host.querySelector('button'));
    host.remove();
  });

  it('leaves the water parameters alone when water is switched off', async () => {
    await open().toggle('show_water_section', false);

    expect(change.calls.allArgs()).toEqual([[{ show_water_section: false }]]);
    expect(recordField).not.toHaveBeenCalled();
    expect(showLoadingSpinner).not.toHaveBeenCalled();
  });

  it('tells the user and changes no method when the switch could not be saved', async () => {
    saves = false;
    const page = open();

    await page.toggle('show_water_section', true);

    expect(page.settings().show_water_section).toBeFalse();
    expect(recordField).not.toHaveBeenCalled();
    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(hideLoadingSpinner).toHaveBeenCalled();
  });

  it('keeps water on and tells the user when the methods could not be saved', async () => {
    recordField.and.resolveTo(false);
    const page = open();

    await page.toggle('show_water_section', true);

    expect(page.settings().show_water_section).toBeTrue();
    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(hideLoadingSpinner).toHaveBeenCalled();
  });

  it('logs an error while recording the water and still hides the spinner', async () => {
    recordField.and.rejectWith(new Error('storage full'));

    await open().toggle('show_water_section', true);

    expect(logError).toHaveBeenCalled();
    expect(hideLoadingSpinner).toHaveBeenCalled();
  });
});
