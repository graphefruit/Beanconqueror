import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';

import { Mill } from '../../../classes/mill/mill';
import { Settings } from '../../../classes/settings/settings';
import { IMill } from '../../../interfaces/mill/iMill';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { UIMillHelper } from '../../../services/uiMillHelper';
import { DeepReadonly } from '../../../stores/core/read-only';
import { MillStore } from '../../../stores/mills/mill.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { MillPage } from '../mill.page';

function mill(name: string, finished = false): DeepReadonly<IMill> {
  const entry = new Mill();
  entry.name = name;
  entry.finished = finished;
  entry.config.uuid = name;
  return JSON.parse(JSON.stringify(entry)) as IMill;
}

describe('MillPage', () => {
  const entries = signal<readonly DeepReadonly<IMill>[]>([]);
  const settings = signal<DeepReadonly<ISettings>>(new Settings());
  let helper: jasmine.SpyObj<UIMillHelper>;

  beforeEach(() => {
    entries.set([]);
    settings.set(new Settings());
    helper = jasmine.createSpyObj<UIMillHelper>('UIMillHelper', ['addMill']);
    helper.addMill.and.resolveTo();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: MillStore, useValue: { entries } },
        { provide: SettingsStore, useValue: { settings } },
        { provide: UIMillHelper, useValue: helper },
        { provide: ModalController, useValue: {} },
      ],
    });
  });

  function page(): MillPage {
    return TestBed.runInInjectionContext(() => new MillPage());
  }

  it('lists the current and the archived grinders by name, following the store', () => {
    const shown = page();
    entries.set([
      mill('Zassenhaus', true),
      mill('Öl-Mühle'),
      mill('Hand grinder'),
      mill('Comandante', true),
    ]);

    expect(shown.mills().map((entry) => entry.name)).toEqual([
      'Hand grinder',
      'Öl-Mühle',
    ]);
    shown.segment.set('archive');
    expect(shown.mills().map((entry) => entry.name)).toEqual([
      'Comandante',
      'Zassenhaus',
    ]);

    entries.set([mill('Zassenhaus', false)]);
    expect(shown.mills()).toEqual([]);
    shown.segment.set('open');
    expect(shown.mills().map((entry) => entry.name)).toEqual(['Zassenhaus']);
  });

  it('offers the archive only when the settings show archived grinders', () => {
    const shown = page();
    settings.set({ ...new Settings(), show_archived_mills: false });
    expect(shown.showArchive()).toBeFalse();

    settings.set({ ...new Settings(), show_archived_mills: true });
    expect(shown.showArchive()).toBeTrue();
  });

  it('adds a grinder through the grinder dialogs', async () => {
    await page().add();

    expect(helper.addMill.calls.allArgs()).toEqual([[]]);
  });

  it('says which segment has no grinder', () => {
    const fixture = TestBed.createComponent(MillPage);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('PAGE_MILL_LIST_NO_MILL_EXISTING');

    fixture.componentInstance.segment.set('archive');
    fixture.detectChanges();
    expect(element.textContent).toContain(
      'PAGE_MILL_LIST_NO_ARCHIVED_MILL_EXISTING',
    );
    expect(element.textContent).not.toContain(
      'PAGE_MILL_LIST_NO_MILL_EXISTING',
    );
  });
});
