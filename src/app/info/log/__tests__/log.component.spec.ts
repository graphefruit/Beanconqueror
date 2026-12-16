import {
  CUSTOM_ELEMENTS_SCHEMA,
  ElementRef,
  provideZonelessChangeDetection,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { Logger } from '../../../../classes/devices/common/logger';
import { Settings } from '../../../../classes/settings/settings';
import { LogLevel } from '../../../../enums/logs/log-level';
import { LogEntry } from '../../../../interfaces/log/log-entry';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { EventQueueService } from '../../../../services/queueService/queue-service.service';
import { ShareService } from '../../../../services/shareService/share-service.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UILog } from '../../../../services/uiLog';
import { SettingsCommands } from '../../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import {
  nameOf,
  SectionHarness,
  until,
} from '../../../../test-utils/settings-section-harness';
import { LogContentComponent } from '../log-content.component';
import { LogTextComponent } from '../log-text/log-text.component';
import {
  LOG_PAGE_SIZE,
  LogViewComponent,
} from '../log-view/log-view.component';
import { LogComponent } from '../log.component';

function entry(_message: string): LogEntry {
  return {
    level: LogLevel.LOG,
    message: _message,
    timestamp: '01.01.2026 10:00:00:000',
    params: [],
  };
}

/** A log whose earlier sessions arrive once loadEarlier() resolves. */
function fakeLog(): Pick<UILog, 'getLogs' | 'loadEarlier'> {
  const logs = [entry('Now')];
  return {
    getLogs: () => logs,
    loadEarlier: () => {
      logs.unshift(entry('Yesterday'));
      return Promise.resolve();
    },
  };
}

/** What the log switches use; switching itself has tests of its own. */
const SWITCH_PROVIDERS = [
  { provide: SettingsStore, useValue: { settings: () => new Settings() } },
  { provide: SettingsCommands, useValue: {} },
  { provide: UIAlert, useValue: {} },
  { provide: CoffeeBluetoothDevicesService, useValue: {} },
  { provide: EventQueueService, useValue: {} },
  // The page takes focus for a search hit (focusOnEnter).
  {
    provide: ActivatedRoute,
    useValue: { snapshot: { queryParamMap: convertToParamMap({}) } },
  },
  { provide: ElementRef, useValue: new ElementRef(document.body) },
];

function settled(): Promise<void> {
  return new Promise((_resolve) => setTimeout(_resolve));
}

describe('Opening the log', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        LogComponent,
        LogContentComponent,
        LogViewComponent,
        LogTextComponent,
        { provide: UILog, useValue: fakeLog() },
        { provide: ShareService, useValue: {} },
        { provide: ModalController, useValue: {} },
        ...SWITCH_PROVIDERS,
      ],
    });
  });

  it('shares the logs from its content through the share service, also beside the hub', async () => {
    const shareLogs = jasmine.createSpy('shareLogs').and.resolveTo();
    TestBed.overrideProvider(ShareService, { useValue: { shareLogs } });
    const content = TestBed.inject(LogContentComponent);

    await content.share();

    expect(shareLogs).toHaveBeenCalledOnceWith();
  });

  it('takes the focus to a search hit when the page shows', async () => {
    const page = TestBed.inject(LogComponent);

    await expectAsync(page.ionViewDidEnter()).toBeResolved();
  });

  it('shows the entries of earlier sessions on the page of the entries', async () => {
    const component = TestBed.inject(LogViewComponent);

    component.ngOnInit();
    await settled();

    expect(component.lines()).toEqual([
      { head: '01.01.2026 10:00:00:000 · Log', message: 'Now', error: false },
      {
        head: '01.01.2026 10:00:00:000 · Log',
        message: 'Yesterday',
        error: false,
      },
    ]);
  });

  it('shares the logs from the page of the entries, too', async () => {
    const shareLogs = jasmine.createSpy('shareLogs').and.resolveTo();
    TestBed.overrideProvider(ShareService, { useValue: { shareLogs } });

    await TestBed.inject(LogViewComponent).share();

    expect(shareLogs).toHaveBeenCalledOnceWith();
  });

  it('shows only the errors when asked, again from the newest page', () => {
    const logs = [
      entry('Fine'),
      { ...entry('Broken'), level: LogLevel.ERR },
      entry('Fine again'),
    ];
    TestBed.overrideProvider(UILog, {
      useValue: { getLogs: () => logs, loadEarlier: () => Promise.resolve() },
    });
    const component = TestBed.inject(LogViewComponent);
    component.ngOnInit();

    component.choose('errors');

    expect(component.lines().map((line) => line.message)).toEqual(['Broken']);
    expect(component.hasEarlier()).toBeFalse();

    component.choose('all');

    expect(component.lines().length).toBe(3);
  });

  it('shows the entries of earlier sessions in the log text', async () => {
    const component = TestBed.inject(LogTextComponent);

    component.ngOnInit();
    await settled();

    expect(
      (JSON.parse(component.logString()) as LogEntry[]).map(
        (_entry) => _entry.message,
      ),
    ).toEqual(['Yesterday', 'Now']);
  });

  it('keeps the entries of this session and says so when earlier ones cannot be read', async () => {
    const error = jasmine.createSpy('error');
    TestBed.overrideProvider(UILog, {
      useValue: {
        getLogs: () => [entry('Now')],
        loadEarlier: () => Promise.reject(new Error('unreadable')),
        error,
      },
    });
    const component = TestBed.inject(LogViewComponent);

    component.ngOnInit();
    await settled();

    expect(component.lines().map((_line) => _line.message)).toEqual(['Now']);
    expect(component.earlierFailed()).toBeTrue();
    expect(error).toHaveBeenCalledOnceWith(
      'Logs - earlier log entries not read',
      jasmine.any(Error),
    );
  });

  it('keeps the log text of this session when earlier entries cannot be read', async () => {
    const error = jasmine.createSpy('error');
    TestBed.overrideProvider(UILog, {
      useValue: {
        getLogs: () => [entry('Now')],
        loadEarlier: () => Promise.reject(new Error('unreadable')),
        error,
      },
    });
    const component = TestBed.inject(LogTextComponent);

    component.ngOnInit();
    await settled();

    expect(
      (JSON.parse(component.logString()) as LogEntry[]).map(
        (_entry) => _entry.message,
      ),
    ).toEqual(['Now']);
    expect(error).toHaveBeenCalledOnceWith(
      'Logs - earlier log entries not read',
      jasmine.any(Error),
    );
  });

  it('shows the current session in the log text while earlier ones load', () => {
    const component = TestBed.inject(LogTextComponent);

    component.ngOnInit();

    expect(
      (JSON.parse(component.logString()) as LogEntry[]).map(
        (_entry) => _entry.message,
      ),
    ).toEqual(['Now']);
  });

  it('shows the newest entries a page at a time, so screen readers can read the page', () => {
    const logs = Array.from({ length: LOG_PAGE_SIZE * 2 + 1 }, (_value, _i) =>
      entry(`Entry ${_i}`),
    );
    TestBed.overrideProvider(UILog, {
      useValue: {
        getLogs: () => logs,
        loadEarlier: () => Promise.resolve(),
      },
    });
    const component = TestBed.inject(LogViewComponent);
    component.ngOnInit();

    expect(component.lines().length).toBe(LOG_PAGE_SIZE);
    expect(component.lines()[0].message).toBe(`Entry ${LOG_PAGE_SIZE * 2}`);
    expect(component.hasEarlier()).toBe(true);

    component.showEarlier();
    component.showEarlier();

    expect(component.lines().length).toBe(LOG_PAGE_SIZE * 2 + 1);
    expect(component.lines().at(-1)?.message).toBe('Entry 0');
    expect(component.hasEarlier()).toBe(false);
  });

  it('names the level of an entry, not only its colour', () => {
    TestBed.overrideProvider(UILog, {
      useValue: {
        getLogs: () => [
          { ...entry('Broken'), level: LogLevel.ERR, params: [{ id: 1 }] },
        ],
        loadEarlier: () => Promise.resolve(),
      },
    });
    const component = TestBed.inject(LogViewComponent);
    component.ngOnInit();

    expect(component.lines()).toEqual([
      {
        head: '01.01.2026 10:00:00:000 · Error',
        message: 'Broken - [{"id":1}]',
        error: true,
      },
    ]);
  });
});

describe('LogContentComponent', () => {
  it('offers the one Bluetooth log switch with the stored value and switches it off', async () => {
    const harness = new SectionHarness(LogContentComponent, [
      provideRouter([]),
      { provide: ShareService, useValue: {} },
    ]);
    harness.configure();
    harness.given({ bluetooth_log: true });
    await harness.render();
    const disable = spyOn(Logger, 'disableLog');

    const switches = harness.switches();
    expect(switches.map(nameOf)).toEqual(['Bluetooth log file active']);
    const bluetoothLog = switches[0];
    expect(bluetoothLog.id).toBe('logs.bluetooth');
    expect(bluetoothLog.getAttribute('aria-checked')).toBe('true');

    await harness.tap(bluetoothLog);

    expect(harness.stored().bluetooth_log).toBeFalse();
    expect(disable).toHaveBeenCalledTimes(1);
  });

  it('shows the Bluetooth log switch as stored when switching could not be saved', async () => {
    const harness = new SectionHarness(LogContentComponent, [
      provideRouter([]),
      { provide: ShareService, useValue: {} },
    ]);
    harness.configure();
    harness.given({ bluetooth_log: true });
    await harness.render();
    const disable = spyOn(Logger, 'disableLog');
    harness.db.failingWrites.add('SETTINGS');
    harness.db.set.calls.reset();
    const bluetoothLog = harness.switches()[0];

    await harness.tap(bluetoothLog);
    await until(() => harness.db.set.calls.count() > 0);
    await harness.settle();

    expect(harness.stored().bluetooth_log).toBeTrue();
    expect(bluetoothLog.getAttribute('aria-checked')).toBe('true');
    expect(disable).not.toHaveBeenCalled();
  });
});

describe('LogTextComponent', () => {
  it('shows the entries of earlier sessions in the text field once they are read', async () => {
    let read: () => void;
    const logs = [entry('Now')];
    TestBed.configureTestingModule({
      imports: [LogTextComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        {
          provide: UILog,
          useValue: {
            getLogs: () => logs,
            loadEarlier: () =>
              new Promise<void>((resolve) => (read = resolve)).then(() => {
                logs.unshift(entry('Yesterday'));
              }),
          },
        },
        { provide: ModalController, useValue: {} },
      ],
    });
    TestBed.overrideComponent(LogTextComponent, {
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const fixture = TestBed.createComponent(LogTextComponent);
    const shown = () =>
      (
        JSON.parse(
          (fixture.nativeElement as HTMLElement).querySelector('textarea')
            .value,
        ) as LogEntry[]
      ).map((_entry) => _entry.message);
    await fixture.whenStable();
    expect(shown()).toEqual(['Now']);

    read();
    await settled();
    await fixture.whenStable();

    expect(shown()).toEqual(['Yesterday', 'Now']);
  });
});
