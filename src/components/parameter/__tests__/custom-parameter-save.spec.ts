import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { TranslateModule } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import { DefaultCustomParameterComponent } from '../default-custom-parameter/default-custom-parameter.component';
import { ListViewCustomParameterComponent } from '../list-view-custom-parameter/list-view-custom-parameter.component';
import { ManageCustomParameterComponent } from '../manage-custom-parameter/manage-custom-parameter.component';
import { RepeatCustomParameterComponent } from '../repeat-custom-parameter/repeat-custom-parameter.component';
import { SortCustomParameterComponent } from '../sort-custom-parameter/sort-custom-parameter.component';

interface ParameterTab {
  data: Settings | Preparation;
  save(): Promise<void>;
}

const TABS: [string, Type<ParameterTab>][] = [
  ['manage', ManageCustomParameterComponent],
  ['default', DefaultCustomParameterComponent],
  ['sort', SortCustomParameterComponent],
  ['list view', ListViewCustomParameterComponent],
  ['repeat', RepeatCustomParameterComponent],
];

for (const [name, tab] of TABS) {
  describe(`The ${name} tab of custom parameters`, () => {
    let saveCustomParameters: jasmine.Spy;
    let saveSettings: jasmine.Spy;
    let showMessage: jasmine.Spy;

    beforeEach(() => {
      saveCustomParameters = jasmine
        .createSpy('saveCustomParameters')
        .and.resolveTo(true);
      saveSettings = jasmine.createSpy('saveSettings').and.resolveTo();
      showMessage = jasmine.createSpy('showMessage').and.resolveTo();
      TestBed.configureTestingModule({
        imports: [tab, TranslateModule.forRoot()],
        providers: [
          { provide: PreparationCommands, useValue: { saveCustomParameters } },
          { provide: UISettingsStorage, useValue: { saveSettings } },
          { provide: UIAlert, useValue: { showMessage } },
          { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        ],
      });
      TestBed.overrideTemplate(tab, '');
    });

    function create(data: Settings | Preparation): ParameterTab {
      const component = TestBed.createComponent(tab).componentInstance;
      component.data = data;
      return component;
    }

    it('stores a method through the preparation commands', async () => {
      const preparation = new Preparation();

      await create(preparation).save();

      expect(saveCustomParameters).toHaveBeenCalledOnceWith(preparation);
      expect(saveSettings).not.toHaveBeenCalled();
      expect(showMessage).not.toHaveBeenCalled();
    });

    it('reports once when the method could not be stored', async () => {
      saveCustomParameters.and.resolveTo(false);

      await create(new Preparation()).save();

      expect(showMessage).toHaveBeenCalledOnceWith(
        'STORAGE_SAVE_FAILED',
        undefined,
        undefined,
        true,
      );
    });

    it('stores the settings as before', async () => {
      const settings = new Settings();

      await create(settings).save();

      expect(saveSettings).toHaveBeenCalledOnceWith(settings);
      expect(saveCustomParameters).not.toHaveBeenCalled();
    });
  });
}
