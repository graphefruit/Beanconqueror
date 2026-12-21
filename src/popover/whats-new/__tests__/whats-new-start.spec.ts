import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { Settings } from '../../../classes/settings/settings';
import { Version } from '../../../classes/version/iVersion';
import { UILog } from '../../../services/uiLog';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UiVersionStorage } from '../../../services/uiVersionStorage';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { FakeSettingsStore } from '../../../test-utils/fake-settings-store';
import { WhatsNewNews } from '../whats-new-news';
import {
  WHATS_NEW_MODAL_ID,
  WhatsNewPopoverComponent,
} from '../whats-new-popover.component';
import { WhatsNewStart } from '../whats-new-start';

describe('WhatsNewStart', () => {
  let settings: Settings;
  let version: Version;
  let store: FakeSettingsStore;
  let create: jasmine.Spy;
  let closed: () => void;
  let logError: jasmine.Spy;
  let app: Promise<string>;

  beforeEach(() => {
    settings = new Settings();
    version = new Version();
    store = new FakeSettingsStore();
    logError = jasmine.createSpy('error');
    app = Promise.resolve('9.0.0');
    create = jasmine.createSpy('create').and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () =>
        new Promise<void>((resolve) => {
          closed = resolve;
        }),
    });
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { create } },
        { provide: SettingsStore, useValue: store },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => settings },
        },
        { provide: UiVersionStorage, useValue: { getVersion: () => version } },
        { provide: UILog, useValue: { error: logError } },
        {
          provide: WhatsNewNews,
          useValue: {
            released: () => ['9.0.0', '8.8.0', '8.7.0'],
            appVersion: () => app,
          },
        },
      ],
    });
  });

  function start(): WhatsNewStart {
    return TestBed.inject(WhatsNewStart);
  }

  it('shows every version missed and stores the app version once closed', async () => {
    settings.user.whats_new_seen = '8.7.0';

    const shown = start().show(false, true);
    await new Promise((resolve) => setTimeout(resolve));

    expect(create).toHaveBeenCalledOnceWith({
      component: WhatsNewPopoverComponent,
      id: WHATS_NEW_MODAL_ID,
      componentProps: {
        versions: ['9.0.0', '8.8.0'],
        after: '8.7.0',
        backedUp: true,
      },
    });
    // Seen only once it was closed.
    expect(store.writes).toEqual([]);
    closed();
    await shown;
    expect(store.writes).toEqual([
      { user: jasmine.objectContaining({ whats_new_seen: '9.0.0' }) },
    ]);
  });

  it('shows a new installation nothing and counts its version as seen', async () => {
    await start().show(true, false);

    expect(create).not.toHaveBeenCalled();
    expect(store.writes).toEqual([
      { user: jasmine.objectContaining({ whats_new_seen: '9.0.0' }) },
    ]);
  });

  it('writes nothing when everything was seen before', async () => {
    version.alreadyDisplayedVersions = ['9.0.0'];

    await start().show(false, false);

    expect(create).not.toHaveBeenCalled();
    expect(store.writes).toEqual([]);
  });

  it('says so in the log when the version seen cannot be stored', async () => {
    store.fail = true;

    await start().show(true, false);

    expect(logError).toHaveBeenCalledWith(
      "What's new - 9.0.0 not stored as seen",
    );
  });

  it('lets the start go on when the dialog cannot be opened', async () => {
    create.and.rejectWith(new Error('no modal'));

    await expectAsync(start().show(false, false)).toBeResolved();

    expect(logError).toHaveBeenCalledOnceWith(
      "What's new - not shown",
      jasmine.any(Error),
    );
    // Not seen, so shown at the next start.
    expect(store.writes).toEqual([]);
  });

  it('lets the start go on when the version cannot be read', async () => {
    app = Promise.reject(new Error('No plugin'));

    await expectAsync(start().show(false, false)).toBeResolved();

    expect(create).not.toHaveBeenCalled();
    expect(logError).toHaveBeenCalledWith(
      "What's new - not shown",
      jasmine.any(Error),
    );
  });
});
