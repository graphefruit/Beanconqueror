import { TestBed } from '@angular/core/testing';

import { AlertController, ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { AppEventType } from '../../enums/appEvent/appEvent';
import { sentenceText } from '../../interfaces/i18n/sentence';
import type { LoadingState } from '../../popover/loading-popover/loading-popover.component';
import {
  advance,
  drainMicrotasks,
  installFakeClock,
  uninstallFakeClock,
} from '../../test-utils/fake-clock';
import { createMockTranslateService } from '../../test-utils/mock-services';
import { PROGRESS_INTERVAL_MS } from '../a11y/announcer.service';
import { LIVE_REGION, LiveRegion } from '../a11y/live-region';
import { EventQueueService } from '../queueService/queue-service.service';
import { UIAlert } from '../uiAlert';

class FakeLiveRegion implements LiveRegion {
  public readonly heard: string[] = [];

  public announce(message: string): void {
    this.heard.push(message);
  }
}

/** An ion-modal as far as the service sees it. */
interface FakeModal {
  options: Record<string, any>;
  present: jasmine.Spy<() => Promise<void>>;
  dismiss: (data?: unknown) => Promise<boolean>;
  onWillDismiss: () => Promise<{ data?: unknown }>;
  /** Emits ionModalWillDismiss, which dismiss() does at once by default. */
  startClosing: (detail: { data?: unknown }) => void;
}

function createModal(options: Record<string, any>): FakeModal {
  let startClosing: (detail: { data?: unknown }) => void;
  const willDismiss = new Promise<{ data?: unknown }>((resolve) => {
    startClosing = resolve;
  });
  return {
    options,
    present: jasmine.createSpy('present').and.resolveTo(),
    dismiss: (data) => {
      startClosing({ data });
      return Promise.resolve(true);
    },
    onWillDismiss: () => willDismiss,
    startClosing: (detail) => startClosing(detail),
  };
}

describe('UIAlert loading spinner', () => {
  let liveRegion: FakeLiveRegion;
  let modals: FakeModal[];
  /** While set, ModalController.create() waits until the test releases it. */
  let holdCreate: boolean;
  let heldCreates: (() => void)[];
  let uiAlert: UIAlert;

  beforeEach(() => {
    installFakeClock();
  });

  afterEach(() => {
    uninstallFakeClock();
  });

  beforeEach(() => {
    liveRegion = new FakeLiveRegion();
    modals = [];
    holdCreate = false;
    heldCreates = [];
    TestBed.configureTestingModule({
      providers: [
        { provide: LIVE_REGION, useValue: liveRegion },
        {
          provide: TranslateService,
          useValue: createMockTranslateService({
            PLEASE_WAIT: 'Please wait...',
          }),
        },
        { provide: AlertController, useValue: {} },
        {
          provide: ModalController,
          useValue: {
            create: (options: Record<string, any>) => {
              const modal = createModal(options);
              modals.push(modal);
              if (!holdCreate) {
                return Promise.resolve(modal);
              }
              return new Promise<FakeModal>((resolve) =>
                heldCreates.push(() => resolve(modal)),
              );
            },
          },
        },
      ],
    });
    uiAlert = TestBed.inject(UIAlert);
  });

  it('is a dialog named after its message that does not take focus', async () => {
    void uiAlert.showLoadingSpinner();
    await drainMicrotasks();

    expect(modals.length).toBe(1);
    expect(modals[0].options).toEqual(
      jasmine.objectContaining({
        keyboardClose: false,
        htmlAttributes: { 'aria-label': 'Please wait...' },
        componentProps: jasmine.objectContaining({
          message: 'Please wait...',
        }),
      }),
    );
    expect(modals[0].present).toHaveBeenCalledTimes(1);
  });

  it('announces its message once when it opens', async () => {
    void uiAlert.showLoadingSpinner();
    await drainMicrotasks();
    await advance(PROGRESS_INTERVAL_MS);

    expect(liveRegion.heard).toEqual(['Please wait...']);
  });

  it('announces a new message at most once per interval, the latest one', async () => {
    void uiAlert.showLoadingSpinner('Reading the photo', false);
    await drainMicrotasks();

    await advance(1000);
    uiAlert.setLoadingSpinnerMessage('Reading the roaster');
    await advance(1000);
    uiAlert.setLoadingSpinnerMessage('Reading the origin');
    expect(liveRegion.heard).toEqual(['Reading the photo']);

    await advance(PROGRESS_INTERVAL_MS - 2000);
    expect(liveRegion.heard).toEqual([
      'Reading the photo',
      'Reading the origin',
    ]);
    void uiAlert.hideLoadingSpinner();
    await drainMicrotasks();
  });

  it('shows a message without announcing it when asked to', async () => {
    void uiAlert.showLoadingSpinner('Loading', false);
    await drainMicrotasks();

    uiAlert.setLoadingSpinnerMessage('Loading: 1 of 1455', false, false);
    await advance(PROGRESS_INTERVAL_MS);

    expect(liveRegion.heard).toEqual(['Loading']);
    void uiAlert.hideLoadingSpinner();
    await drainMicrotasks();
  });

  it('says nothing when it closes and drops a message update still waiting', async () => {
    void uiAlert.showLoadingSpinner();
    await drainMicrotasks();
    await advance(1000);
    uiAlert.setLoadingSpinnerMessage('Almost done');

    void uiAlert.hideLoadingSpinner();
    await drainMicrotasks();
    await advance(PROGRESS_INTERVAL_MS);

    expect(liveRegion.heard).toEqual(['Please wait...']);
    expect(uiAlert.isLoadingSpinnerShown()).toBeFalse();
  });

  it('drops a waiting message update at once when hidden while it is still opening', async () => {
    void uiAlert.showLoadingSpinner();
    await drainMicrotasks();
    await advance(1000);
    uiAlert.setLoadingSpinnerMessage('Almost done');
    // Ionic does not start to close an overlay that is still opening.
    let finishOpening: () => void;
    modals[0].dismiss = (data) =>
      new Promise<boolean>((resolve) => {
        finishOpening = () => {
          modals[0].startClosing({ data });
          resolve(true);
        };
      });

    void uiAlert.hideLoadingSpinner();
    await drainMicrotasks();
    uiAlert.setLoadingSpinnerMessage('Done');
    await advance(PROGRESS_INTERVAL_MS);

    expect(liveRegion.heard).toEqual(['Please wait...']);
    finishOpening();
    await drainMicrotasks();
    expect(uiAlert.isLoadingSpinnerShown()).toBeFalse();
  });

  it('drops what was waiting for a loading spinner that another one opened at the same time replaces', async () => {
    holdCreate = true;
    void uiAlert.showLoadingSpinner('Connecting', false);
    void uiAlert.showLoadingSpinner('Reading the scale', false);
    await drainMicrotasks();
    expect(heldCreates.length).toBe(2);

    heldCreates[0]();
    await drainMicrotasks();
    await advance(1000);
    uiAlert.setLoadingSpinnerMessage('Connected');
    heldCreates[1]();
    await drainMicrotasks();
    await advance(PROGRESS_INTERVAL_MS);

    // 'Connected' was meant for the first one, which is no longer on top.
    expect(liveRegion.heard).toEqual(['Connecting', 'Reading the scale']);
    void uiAlert.hideLoadingSpinner();
    await drainMicrotasks();
  });

  it('stops announcing once it is closed with its own cancel button', async () => {
    void uiAlert.showLoadingSpinner();
    await drainMicrotasks();
    await advance(1000);
    uiAlert.setLoadingSpinnerMessage('Still connecting');

    void modals[0].dismiss({ dismissed: true });
    await drainMicrotasks();
    await advance(PROGRESS_INTERVAL_MS);
    uiAlert.setLoadingSpinnerMessage('Giving up');
    await advance(PROGRESS_INTERVAL_MS);

    expect(liveRegion.heard).toEqual(['Please wait...']);
    void uiAlert.hideLoadingSpinner();
    await drainMicrotasks();
  });

  it('does not repeat the message when another loading spinner replaces it', async () => {
    void uiAlert.showLoadingSpinner();
    await drainMicrotasks();
    void uiAlert.showLoadingSpinner();
    await drainMicrotasks();
    await advance(PROGRESS_INTERVAL_MS);

    expect(modals.length).toBe(2);
    expect(liveRegion.heard).toEqual(['Please wait...']);

    // Updates go to the loading spinner on screen, not to the one it replaced.
    uiAlert.setLoadingSpinnerMessage('Saving');
    expect(liveRegion.heard).toEqual(['Please wait...', 'Saving']);
    void uiAlert.hideLoadingSpinner();
    await drainMicrotasks();
  });

  it('passes on how much is done, and speaks the message without its marks', async () => {
    const told: unknown[] = [];
    TestBed.inject(EventQueueService)
      .on(AppEventType.UPDATE_LOADING_SPINNER_MESSAGE)
      .subscribe(({ payload }) => told.push(payload));
    // Nothing is shown yet that could take it.
    uiAlert.setLoadingProgress('0 of 12', 0, 12);
    void uiAlert.showLoadingSpinner();
    await drainMicrotasks();
    const message = [{ number: '3', unit: '' }, ' of 12'];

    uiAlert.setLoadingProgress(message, 2, 12);
    uiAlert.setLoadingSpinnerMessage('Writing the archive');

    expect(told).toEqual([
      { message, done: 2, total: 12 },
      { message: 'Writing the archive' },
    ]);
    uiAlert.setLoadingProgress(message, 2, 12);
    await advance(PROGRESS_INTERVAL_MS);
    expect(liveRegion.heard).toEqual(['Please wait...', '3 of 12']);
    void uiAlert.hideLoadingSpinner();
    await drainMicrotasks();
  });

  it('counts what is done from none to all, and tells no number where there is only one', async () => {
    const told: unknown[] = [];
    TestBed.inject(EventQueueService)
      .on(AppEventType.UPDATE_LOADING_SPINNER_MESSAGE)
      .subscribe(({ payload }) => {
        const { message, done, total } = payload as LoadingState;
        told.push([sentenceText(message), done, total]);
      });
    const opened = () => {
      const { message, done, total } = modals.at(-1).options[
        'componentProps'
      ] as LoadingState;
      return [sentenceText(message), done, total];
    };
    (TestBed.inject(TranslateService).instant as jasmine.Spy).and.callFake(
      (key: string, params?: { done: string; total: string }) =>
        params ? `${params.done} of ${params.total}` : key,
    );

    void uiAlert.showLoadingCount('COUNT', 2, 'ONE');
    await drainMicrotasks();
    // From the start on, so the card does not change its look right after it opened.
    expect(opened()).toEqual(['0 of 2', 0, 2]);
    expect(told).toEqual([]);
    uiAlert.setLoadingCount('COUNT', 1, 2);
    uiAlert.setLoadingCount('COUNT', 2, 2);
    expect(told).toEqual([
      ['1 of 2', 1, 2],
      ['2 of 2', 2, 2],
    ]);

    told.length = 0;
    void uiAlert.showLoadingCount('COUNT', 1, 'ONE');
    await drainMicrotasks();
    uiAlert.setLoadingCount('COUNT', 1, 1);
    expect(opened()).toEqual(['ONE', undefined, undefined]);
    expect(told).toEqual([]);
    void uiAlert.hideLoadingSpinner();
    await drainMicrotasks();
  });

  it('warns only where the app must stay open, and not on the next one', async () => {
    const warns = () =>
      (modals.at(-1).options['componentProps'] as { warns: boolean }).warns;
    void uiAlert.showLoadingSpinner('PLEASE_WAIT_DO_NOT_CLOSE_APP');
    await drainMicrotasks();
    expect(warns()).toBeTrue();

    void uiAlert.showLoadingSpinner();
    await drainMicrotasks();
    expect(warns()).toBeFalse();
    void uiAlert.hideLoadingSpinner();
    await drainMicrotasks();
  });

  it('announces once while an action runs and closes afterwards', async () => {
    let done = false;
    void uiAlert
      .withLoadingSpinner(() => Promise.resolve('exported'))
      .then(() => (done = true));
    await drainMicrotasks();
    await advance(PROGRESS_INTERVAL_MS);

    expect(done).toBeTrue();
    expect(liveRegion.heard).toEqual(['Please wait...']);
    expect(uiAlert.isLoadingSpinnerShown()).toBeFalse();
  });
});

describe('UIAlert database dialog', () => {
  let alerts: { options: Record<string, any>; dismiss: () => void }[];
  let uiAlert: UIAlert;

  beforeEach(() => {
    installFakeClock();
  });

  afterEach(() => {
    uninstallFakeClock();
  });

  beforeEach(() => {
    alerts = [];
    TestBed.configureTestingModule({
      providers: [
        { provide: LIVE_REGION, useValue: new FakeLiveRegion() },
        { provide: TranslateService, useValue: createMockTranslateService() },
        { provide: ModalController, useValue: {} },
        {
          provide: AlertController,
          useValue: {
            create: (options: Record<string, any>) => {
              let dismiss: () => void;
              const dismissed = new Promise<void>((_resolve) => {
                dismiss = _resolve;
              });
              alerts.push({ options, dismiss: () => dismiss() });
              return Promise.resolve({
                present: () => Promise.resolve(),
                onDidDismiss: () => dismissed,
              });
            },
          },
        },
      ],
    });
    uiAlert = TestBed.inject(UIAlert);
  });

  it('only offers to reload the app and cannot be closed otherwise', async () => {
    void uiAlert.showIOSIndexedDBIssues('MESSAGE', 'TITLE', true);
    await drainMicrotasks();

    expect(alerts.length).toBe(1);
    expect(alerts[0].options.backdropDismiss).toBeFalse();
    expect(
      alerts[0].options.buttons.map(
        (_button: { text: string }) => _button.text,
      ),
    ).toEqual(['IOS_DATABASE_ISSUE_RELOAD_VIEW_BUTTON']);
  });
});

describe('UIAlert confirmation of several texts', () => {
  let alerts: Record<string, any>[];

  beforeEach(() => {
    alerts = [];
    const translate = createMockTranslateService();
    translate.instant.and.callFake(
      (key: string, params?: { count?: number }) =>
        params ? `${key}(${params.count})` : `t:${key}`,
    );
    TestBed.configureTestingModule({
      providers: [
        { provide: LIVE_REGION, useValue: new FakeLiveRegion() },
        { provide: TranslateService, useValue: translate },
        { provide: ModalController, useValue: {} },
        {
          provide: AlertController,
          useValue: {
            create: (options: Record<string, any>) => {
              alerts.push(options);
              return Promise.resolve({
                present: () => Promise.resolve(),
                onDidDismiss: () => Promise.resolve({ role: 'cancel' }),
              });
            },
          },
        },
      ],
    });
  });

  it('asks with the texts one after the other and a translated title', async () => {
    await TestBed.inject(UIAlert).showConfirmOfTexts(
      [
        { key: 'FIRST', params: { count: 1 } },
        { key: 'SECOND', params: { count: 2 } },
      ],
      'TITLE',
    );

    expect(alerts.length).toBe(1);
    expect(alerts[0].subHeader).toBe('FIRST(1) SECOND(2)');
    expect(alerts[0].header).toBe('t:TITLE');
  });

  it('asks yes or no with its own translated words and says which was chosen', async () => {
    const alert = TestBed.inject(UIAlert);

    expect(
      await alert.showConfirmWithYesNoTranslation(
        'QUESTION',
        'TITLE',
        'KEEP',
        'DROP',
        true,
      ),
    ).toBe('NO');
    expect(alerts[0].subHeader).toBe('t:QUESTION');
    expect(alerts[0].header).toBe('t:TITLE');
    expect(
      alerts[0].buttons.map((button: { text: string }) => button.text),
    ).toEqual(['t:DROP', 't:KEEP']);
  });

  it('fills the parameters into a question and its title', async () => {
    await TestBed.inject(UIAlert).showConfirmWithYesNoTranslation(
      'QUESTION',
      'TITLE',
      'KEEP',
      'DROP',
      true,
      { count: 3 },
    );

    expect(alerts[0].subHeader).toBe('QUESTION(3)');
    expect(alerts[0].header).toBe('TITLE(3)');
  });

  it('shows a message with its own translated button', async () => {
    await TestBed.inject(UIAlert).presentCustomPopover(
      'TITLE',
      'TEXT',
      'GOT_IT',
    );

    expect(alerts[0].message).toBe('t:TEXT');
    expect(alerts[0].buttons).toEqual([{ text: 't:GOT_IT' }]);
  });
});

describe('UIAlert message with technical details', () => {
  let alerts: { options: Record<string, any>; element: HTMLElement }[];
  let dismiss: () => void;
  let uiAlert: UIAlert;

  beforeEach(() => {
    installFakeClock();
  });

  afterEach(() => {
    uninstallFakeClock();
  });

  beforeEach(() => {
    alerts = [];
    TestBed.configureTestingModule({
      providers: [
        { provide: LIVE_REGION, useValue: new FakeLiveRegion() },
        {
          provide: TranslateService,
          useValue: createMockTranslateService({
            ERROR_ON_FILE_READING: 'Error while reading file data',
            TECHNICAL_DETAILS: 'Technical details:',
            OK: 'Ok',
          }),
        },
        { provide: ModalController, useValue: {} },
        {
          provide: AlertController,
          useValue: {
            // As ion-alert renders it once created: the message as text.
            create: (options: Record<string, any>) => {
              const element = document.createElement('div');
              const message = document.createElement('div');
              message.className = 'alert-message';
              message.textContent = options.message;
              element.append(message);
              alerts.push({ options, element });
              const dismissed = new Promise<void>((_resolve) => {
                dismiss = _resolve;
              });
              return Promise.resolve(
                Object.assign(element, {
                  present: () => Promise.resolve(),
                  onDidDismiss: () => dismissed,
                }),
              );
            },
          },
        },
      ],
    });
    uiAlert = TestBed.inject(UIAlert);
  });

  /** The texts of the message, in reading order, one per element. */
  function texts(): string[] {
    const message = alerts[0].element.querySelector('.alert-message');
    return [
      message.firstChild.textContent,
      ...Array.from(message.querySelectorAll('p'), (_p) => _p.textContent),
    ];
  }

  it('shows the message first and the technical cause apart below it', async () => {
    void uiAlert.showMessageWithDetails(
      'ERROR_ON_FILE_READING',
      new TypeError('x is null'),
    );
    await drainMicrotasks();

    expect(alerts.length).toBe(1);
    expect(alerts[0].options.message).toBe('Error while reading file data');
    expect(alerts[0].options.header).toBeUndefined();
    expect(alerts[0].options.buttons).toEqual([{ text: 'Ok' }]);
    expect(texts()).toEqual([
      'Error while reading file data',
      'Technical details:',
      'TypeError: x is null',
    ]);
    const details = alerts[0].element.querySelector('.alert-details');
    expect(details.querySelector('.alert-details-label').textContent).toBe(
      'Technical details:',
    );
  });

  it('shows a cause that is no error as its content, and markup as text', async () => {
    void uiAlert.showMessageWithDetails('ERROR_ON_FILE_READING', {
      code: 'OS-PLUG-FILE-0008',
      message: '<b>gone</b>',
    });
    await drainMicrotasks();

    expect(texts()[2]).toBe(
      '{"code":"OS-PLUG-FILE-0008","message":"<b>gone</b>"}',
    );
    expect(alerts[0].element.querySelector('b')).toBeNull();
  });

  it('shows the kind of a cause that refers to itself', async () => {
    const cause: Record<string, unknown> = {};
    cause['self'] = cause;
    void uiAlert.showMessageWithDetails('ERROR_ON_FILE_READING', cause);
    await drainMicrotasks();

    expect(texts()[2]).toBe('object');
  });

  it('shows only the message without details', async () => {
    void uiAlert.showMessageWithDetails('ERROR_ON_FILE_READING', undefined);
    await drainMicrotasks();

    expect(texts()).toEqual(['Error while reading file data']);
    expect(alerts[0].element.querySelector('.alert-details')).toBeNull();
  });

  it('resolves once the alert was closed', async () => {
    let resolved = false;
    void uiAlert
      .showMessageWithDetails('ERROR_ON_FILE_READING', 'not a zip')
      .then(() => (resolved = true));
    await drainMicrotasks();
    expect(texts()[2]).toBe('not a zip');
    expect(resolved).toBeFalse();

    dismiss();
    await drainMicrotasks();

    expect(resolved).toBeTrue();
  });

  it('shows a list below the message, which a screen reader reads as one, its items as text', async () => {
    let resolved = false;
    void uiAlert
      .showMessageWithList('DONE', 'TITLE', 'NOT_TAKEN_OVER', [
        'Row 3: no name',
        '<b>Row 4</b>',
      ])
      .then(() => (resolved = true));
    await drainMicrotasks();

    expect(alerts[0].options.header).toBe('TITLE');
    expect(alerts[0].options.message).toBe('DONE');
    expect(alerts[0].options.buttons).toEqual([{ text: 'Ok' }]);
    expect(texts()).toEqual(['DONE', 'NOT_TAKEN_OVER']);
    const items = alerts[0].element.querySelectorAll(
      '.alert-details > ul > li',
    );
    expect(Array.from(items, (_item) => _item.textContent)).toEqual([
      'Row 3: no name',
      '<b>Row 4</b>',
    ]);
    expect(alerts[0].element.querySelector('b')).toBeNull();
    expect(resolved).toBeFalse();

    dismiss();
    await drainMicrotasks();

    expect(resolved).toBeTrue();
  });
});
