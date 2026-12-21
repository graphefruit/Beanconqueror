import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { AlertController } from '@ionic/angular/standalone';

import { TranslateService } from '@ngx-translate/core';

import { Settings } from '../../classes/settings/settings';
import {
  createMockTranslateService,
  createMockUISettingsStorage,
} from '../../test-utils/mock-services';
import { UIAlert } from '../uiAlert';
import { UIAnalytics } from '../uiAnalytics';
import { UIHelper } from '../uiHelper';
import { UILog } from '../uiLog';
import { UISettingsStorage } from '../uiSettingsStorage';

describe('UIAnalytics.followAnswer', () => {
  let service: UIAnalytics;
  let enable: jasmine.Spy;
  let disable: jasmine.Spy;

  beforeEach(() => {
    const settingsStorage = createMockUISettingsStorage();
    settingsStorage.getSettings.and.returnValue(new Settings());
    TestBed.configureTestingModule({
      providers: [
        UIAnalytics,
        { provide: AlertController, useValue: {} },
        { provide: TranslateService, useValue: createMockTranslateService() },
        { provide: UIHelper, useValue: {} },
        { provide: UISettingsStorage, useValue: settingsStorage },
        { provide: UIAlert, useValue: {} },
        {
          provide: UILog,
          useValue: jasmine.createSpyObj('UILog', ['log', 'info', 'error']),
        },
        {
          provide: Router,
          useValue: { events: { subscribe: () => undefined } },
        },
      ],
    });
    service = TestBed.inject(UIAnalytics);
    enable = spyOn(service, 'enableTracking').and.resolveTo();
    disable = spyOn(service, 'disableTracking');
  });

  it('tracks only after a yes', async () => {
    await service.followAnswer(true);
    expect(enable).toHaveBeenCalledTimes(1);
    expect(disable).not.toHaveBeenCalled();
  });

  it('keeps tracking off after a no, for example from an imported backup', async () => {
    await service.followAnswer(false);
    expect(enable).not.toHaveBeenCalled();
    expect(disable).toHaveBeenCalledTimes(1);
  });
});
