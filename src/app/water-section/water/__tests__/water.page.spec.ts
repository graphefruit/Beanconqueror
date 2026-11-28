import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';

import { Settings } from '../../../../classes/settings/settings';
import { Water } from '../../../../classes/water/water';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { IWater } from '../../../../interfaces/water/iWater';
import { UIWaterHelper } from '../../../../services/uiWaterHelper';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { WaterStore } from '../../../../stores/waters/water.store';
import { WaterPage } from '../water.page';

function water(name: string, finished = false): DeepReadonly<IWater> {
  const entry = new Water();
  entry.name = name;
  entry.finished = finished;
  entry.config.uuid = name;
  return JSON.parse(JSON.stringify(entry)) as IWater;
}

function settings(fields: Partial<ISettings> = {}): DeepReadonly<ISettings> {
  return { ...new Settings(), ...fields };
}

describe('WaterPage', () => {
  const entries = signal<readonly DeepReadonly<IWater>[]>([]);
  const shownSettings = signal(settings());
  let helper: jasmine.SpyObj<UIWaterHelper>;

  beforeEach(() => {
    entries.set([]);
    shownSettings.set(settings());
    helper = jasmine.createSpyObj<UIWaterHelper>('UIWaterHelper', ['addWater']);
    helper.addWater.and.resolveTo();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: WaterStore, useValue: { entries } },
        { provide: SettingsStore, useValue: { settings: shownSettings } },
        { provide: BrewUsageStore, useValue: { byWater: signal(new Map()) } },
        { provide: UIWaterHelper, useValue: helper },
        { provide: ModalController, useValue: {} },
      ],
    });
  });

  function page(): WaterPage {
    return TestBed.runInInjectionContext(() => new WaterPage());
  }

  it('lists the current and the archived waters by name, following the store', () => {
    const shown = page();
    entries.set([
      water('Zisterne', true),
      water('Tap water'),
      water('Öko-Quelle'),
      water('Alpine', true),
    ]);

    expect(shown.waters().map((entry) => entry.name)).toEqual([
      'Öko-Quelle',
      'Tap water',
    ]);
    shown.segment.set('archiv');
    expect(shown.waters().map((entry) => entry.name)).toEqual([
      'Alpine',
      'Zisterne',
    ]);

    entries.set([water('Zisterne')]);
    expect(shown.waters()).toEqual([]);
    shown.segment.set('open');
    expect(shown.waters().map((entry) => entry.name)).toEqual(['Zisterne']);
  });

  it('offers the archive only when the settings show archived waters', () => {
    const shown = page();
    shownSettings.set(settings({ show_archived_waters: false }));
    expect(shown.showArchive()).toBeFalse();

    shownSettings.set(settings({ show_archived_waters: true }));
    expect(shown.showArchive()).toBeTrue();
  });

  it('lists the archive only while archived beans are shown, as before', () => {
    const shown = page();
    entries.set([water('Zisterne', true)]);
    shown.segment.set('archiv');
    shownSettings.set(settings({ show_archived_beans: false }));

    expect(shown.waters()).toEqual([]);
    expect(shown.showsSegment()).toBeFalse();

    shownSettings.set(settings({ show_archived_beans: true }));
    expect(shown.waters().map((entry) => entry.name)).toEqual(['Zisterne']);
  });

  it('adds a water through the water dialogs', async () => {
    await page().add();

    expect(helper.addWater.calls.allArgs()).toEqual([[]]);
  });

  it('says which segment has no water, and nothing for a hidden archive', () => {
    const fixture = TestBed.createComponent(WaterPage);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('WATER_SECTION.YOU_GOT_NO_WATER');

    fixture.componentInstance.segment.set('archiv');
    fixture.detectChanges();
    expect(element.textContent).toContain(
      'WATER_SECTION.YOU_GOT_NO_ARCHIVED_WATER',
    );

    shownSettings.set(settings({ show_archived_beans: false }));
    fixture.detectChanges();
    expect(element.textContent).not.toContain('WATER_SECTION.YOU_GOT_NO');
  });
});
