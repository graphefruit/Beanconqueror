import { TestBed } from '@angular/core/testing';

import { CapgoLLM } from '@capgo/capacitor-llm';
import { CapgoLLMWeb } from '@capgo/capacitor-llm/dist/esm/web';
import { Subject } from 'rxjs';

import { AI_PROVIDER_ENUM } from '../../../../enums/settings/aiProvider';
import { VISUALIZER_SERVER_ENUM } from '../../../../enums/settings/visualizerServer';
import { WEBHOOK_AUTH_TYPE_ENUM } from '../../../../enums/settings/webhookAuthType';
import { environment } from '../../../../environments/environment';
import {
  GEMINI_NANO,
  GeminiNano,
} from '../../../../services/aiBeanImport/gemini-nano';
import { TextToSpeechService } from '../../../../services/textToSpeech/text-to-speech.service';
import { ThemeService } from '../../../../services/theme/theme.service';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIExcel } from '../../../../services/uiExcel';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIHelper } from '../../../../services/uiHelper';
import { UIToast } from '../../../../services/uiToast';
import { VisualizerService } from '../../../../services/visualizerService/visualizer-service.service';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { BackupCommands } from '../../../../stores/settings/backup-commands';
import { SettingsCommands } from '../../../../stores/settings/settings-commands';
import { accessibleName } from '../../../../test-utils/accessible-name';
import { SectionHarness } from '../../../../test-utils/settings-section-harness';
import { DataBackupComponent } from '../../../profile/data/data-backup.component';
import { SettingsEditor } from '../../settings-editor';
import { SettingsAiComponent } from '../settings-ai.component';
import { SettingsArchiveComponent } from '../settings-archive.component';
import { SettingsHapticComponent } from '../settings-haptic.component';
import { SettingsSpeechComponent } from '../settings-speech.component';
import { SettingsStatisticsComponent } from '../settings-statistics.component';
import { SettingsVisualizerComponent } from '../settings-visualizer.component';
import { SettingsWebhookComponent } from '../settings-webhook.component';

describe('settings sections of the general tab', () => {
  describe('switches', () => {
    for (const [section, key, title] of [
      [
        SettingsArchiveComponent,
        'show_archived_brews',
        'PAGE_SETTINGS_SHOW_ARCHIVED_BREWS',
      ],
      [
        SettingsHapticComponent,
        'haptic_feedback_active',
        'HAPTIC_FEEDBACK.ACTIVATE',
      ],
    ] as const) {
      it(`${section.name} stores ${key}`, async () => {
        const harness = new SectionHarness<unknown>(section);
        harness.configure();
        await harness.render();

        await harness.tap(harness.switch(harness.t(title)));

        expect(harness.stored()[key]).toBe(!harness.initial[key]);
      });
    }

    it('shows and stores the archived green beans, not the grinders, under roasting', async () => {
      const harness = new SectionHarness(SettingsArchiveComponent);
      harness.configure();
      harness.given({
        show_roasting_section: true,
        show_archived_green_beans: false,
        show_archived_mills: true,
      });
      await harness.render();
      const greenBeans = harness.switch(
        harness.t('PAGE_SETTINGS_SHOW_ARCHIVED_GREEN_BEANS'),
      );
      expect(greenBeans.getAttribute('aria-checked')).toBe('false');

      await harness.tap(greenBeans);

      expect(harness.stored().show_archived_green_beans).toBeTrue();
      expect(harness.stored().show_archived_mills).toBeTrue();
    });

    it('names the switches of the statistics apart from those of the archive', async () => {
      const harness = new SectionHarness(SettingsStatisticsComponent);
      harness.configure();
      await harness.render();

      expect(harness.switches().map((each) => each.textContent.trim())).toEqual(
        [
          harness.t('SETTINGS_ROW.COUNT_ARCHIVED_PREPARATIONS'),
          harness.t('SETTINGS_ROW.COUNT_ARCHIVED_MILLS'),
        ],
      );
      await harness.tap(
        harness.switch(harness.t('SETTINGS_ROW.COUNT_ARCHIVED_MILLS')),
      );
      expect(harness.stored().statistics.show_archived_mills).toBeFalse();
    });

    it('stores the bean date of the statistics chosen in its sheet', async () => {
      const harness = new SectionHarness(SettingsStatisticsComponent);
      harness.configure();
      await harness.render();
      const name = harness.t('PAGE_SETTINGS_STATISTIC_BEAN_DATE_FIELD');

      await harness.choose(name, 'ROAST');

      expect(harness.stored().statistics.bean_date_field).toBe('ROAST');
      expect(harness.offered().options.length).toBe(4);
      expect(harness.choiceRow(name)?.textContent).toContain(
        harness.t('BEAN_DATA_ROASTING_DATE'),
      );
    });
  });

  describe('data', () => {
    for (const language of ['en', 'de'] as const) {
      for (const platform of ['android', 'ios']) {
        it(`on ${platform} says with each export in ${language} that the file contains your data`, async () => {
          const harness = new SectionHarness(DataBackupComponent, [
            {
              provide: BackupCommands,
              useValue: {
                lastAutomaticBackup: () => Promise.resolve(undefined),
              },
            },
            { provide: UIAnalytics, useValue: {} },
            { provide: UIExcel, useValue: {} },
            { provide: UIFileHelper, useValue: {} },
            { provide: UIHelper, useValue: {} },
            { provide: ThemeService, useValue: {} },
            { provide: PreparationStore, useValue: { entries: () => [] } },
          ]);
          harness.platforms = ['capacitor', platform];
          harness.configure();
          await harness.render(language);
          const hint = harness.t('EXPORT_PRIVACY_HINT');

          // The one main action: the hint follows it in the reading order.
          const status = harness.element.querySelector('.status');
          expect(status.querySelector('ion-button').textContent).toContain(
            harness.t('DATA_BACKUP.EXPORT_NOW'),
          );
          expect(status.textContent).toContain(hint);
          // The full export: part of the item's name, so the screen reader
          // reads it with the export.
          const folderExport = [
            ...harness.element.querySelectorAll('ion-item'),
          ].filter((item) =>
            item.textContent.includes(harness.t('FULL_EXPORT_TO_DIRECTORY')),
          );
          expect(folderExport.length).toBe(1);
          expect(accessibleName(folderExport[0])).toContain(hint);
        });
      }
    }
  });

  describe('visualizer', () => {
    let harness: SectionHarness<SettingsVisualizerComponent>;
    let brews: ({
      flow_profile: string;
      customInformation?: { visualizer_id: string };
    } | null)[];
    const brewEvents = new Subject<void>();
    const visualizer = jasmine.createSpyObj<VisualizerService>(
      'VisualizerService',
      ['checkConnection', 'uploadToVisualizer'],
    );
    const toast = jasmine.createSpyObj<UIToast>('UIToast', {
      showInfoToastBottom: Promise.resolve(),
    });

    beforeEach(async () => {
      brews = [
        { flow_profile: 'a', customInformation: { visualizer_id: '' } },
        { flow_profile: 'b', customInformation: { visualizer_id: '' } },
      ];
      harness = new SectionHarness(SettingsVisualizerComponent, [
        {
          provide: UIBrewStorage,
          useValue: {
            getAllEntries: () => brews,
            getRawEntries: () => brews,
            attachOnEvent: () => brewEvents.asObservable(),
          },
        },
        { provide: VisualizerService, useValue: visualizer },
        { provide: UIToast, useValue: toast },
      ]);
      harness.configure();
      harness.given({
        visualizer_active: true,
        visualizer_username: 'me',
        visualizer_password: 'secret',
        visualizer_url: 'http://own',
        visualizer_server: VISUALIZER_SERVER_ENUM.CUSTOM,
      });
      await harness.render();
    });

    function brewsToUpload(): string {
      return harness.element.querySelector('ion-note')?.textContent.trim();
    }

    it('counts the stored brews without building a brew of each', async () => {
      brews.push({ flow_profile: 'c' });
      const storage = TestBed.inject(UIBrewStorage);
      spyOn(storage, 'getAllEntries').and.throwError('builds every brew');
      brewEvents.next();
      await harness.settle();

      expect(brewsToUpload()).toBe('3');
    });

    it('counts past a stored brew that is no object', async () => {
      brews.push(null);
      brewEvents.next();
      await harness.settle();

      expect(brewsToUpload()).toBe('2');
    });

    it('offers to upload the brews visualizer.coffee does not have', async () => {
      expect(brewsToUpload()).toBe('2');

      brews[0].customInformation.visualizer_id = 'v1';
      brewEvents.next();
      await harness.settle();

      expect(brewsToUpload()).toBe('1');
    });

    it('takes the address of visualizer.coffee with that server', async () => {
      await harness.choose(
        harness.t('VISUALIZER.CHOOSE_SERVER'),
        VISUALIZER_SERVER_ENUM.VISUALIZER,
      );

      expect(harness.stored().visualizer_server).toBe(
        VISUALIZER_SERVER_ENUM.VISUALIZER,
      );
      expect(harness.stored().visualizer_url).toBe(
        'https://visualizer.coffee/',
      );
    });

    it('ends the address with a slash when the field is left', async () => {
      harness.call('normalizeUrl');
      await harness.fixture.whenStable();
      expect(harness.stored().visualizer_url).toBe('http://own/');

      const writes = harness.db.writes('SETTINGS');
      harness.call('normalizeUrl');
      await harness.fixture.whenStable();
      expect(harness.db.writes('SETTINGS')).toBe(writes);
    });

    it('tells whether the server answers', async () => {
      visualizer.checkConnection.and.resolveTo(true);
      await harness.call('checkConnection');
      expect(toast.showInfoToastBottom.calls.any()).toBeTrue();

      visualizer.checkConnection.and.resolveTo(false);
      await harness.call('checkConnection');
      expect(harness.showMessage.calls.mostRecent().args).toEqual([
        'VISUALIZER.CONNECTION.UNSUCCESSFULLY',
        undefined,
        undefined,
        true,
      ]);
    });

    it('uploads the brews and tells when one could not be uploaded', async () => {
      visualizer.uploadToVisualizer.and.resolveTo();
      await harness.call('uploadBrews');
      expect(visualizer.uploadToVisualizer.calls.count()).toBe(2);
      expect(harness.showMessage.calls.mostRecent().args).toEqual([
        'VISUALIZER.ALL_SHOTS_UPLOADED',
        undefined,
        undefined,
        true,
      ]);

      visualizer.uploadToVisualizer.and.rejectWith(new Error('offline'));
      await harness.call('uploadBrews');
      expect(harness.showMessage.calls.mostRecent().args).toEqual([
        'VISUALIZER.NOT_ALL_SHOTS_UPLOADED',
        undefined,
        undefined,
        true,
      ]);
    });
  });

  describe('brew by weight webhook', () => {
    let harness: SectionHarness<SettingsWebhookComponent>;
    // The network is the boundary; the plugins of the browser build use it.
    let get: jasmine.Spy;
    const toast = jasmine.createSpyObj<UIToast>('UIToast', {
      showInfoToastBottom: Promise.resolve(),
      showUndoToast: Promise.resolve(false),
      announceUndone: undefined,
    });

    beforeEach(async () => {
      toast.showUndoToast.and.resolveTo(false);
      harness = new SectionHarness(SettingsWebhookComponent, [
        { provide: UIToast, useValue: toast },
      ]);
      harness.configure();
      const settings = harness.initial;
      settings.brew_by_weight_webhook.active = true;
      settings.brew_by_weight_webhook.url = '192.168.1.50/off';
      settings.brew_by_weight_webhook.authType = WEBHOOK_AUTH_TYPE_ENUM.BEARER;
      await harness.render();
      get = spyOn(window, 'fetch').and.callFake(() =>
        Promise.resolve(new Response('', { status: 200 })),
      );
    });

    it('adds http:// to the address and warns about plain http with a password', async () => {
      harness.call('normalizeUrl');
      await harness.fixture.whenStable();
      await harness.settle();

      expect(harness.stored().brew_by_weight_webhook.url).toBe(
        'http://192.168.1.50/off',
      );
      expect(harness.element.textContent).toContain(
        harness.t('BREW_BY_WEIGHT_WEBHOOK.HTTP_AUTH_WARNING'),
      );
    });

    it('saves a typed address once, when the field is left, not per key', async () => {
      const change = spyOn(
        TestBed.inject(SettingsCommands),
        'change',
      ).and.callThrough();
      const field = harness.element.querySelector<
        HTMLElement & { value: string }
      >('ion-input[id="webhook.url"]');
      for (const value of ['1', '10', '10.0.0.1']) {
        field.value = value;
        field.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
      }
      await harness.settle();
      expect(change).not.toHaveBeenCalled();

      field.dispatchEvent(new CustomEvent('ionBlur'));
      await harness.settle();

      expect(change.calls.allArgs()).toEqual([
        [{ brew_by_weight_webhook: { url: '10.0.0.1' } }],
        [{ brew_by_weight_webhook: { url: 'http://10.0.0.1' } }],
      ]);
      expect(harness.stored().brew_by_weight_webhook.url).toBe(
        'http://10.0.0.1',
      );
    });

    it('tests the address', async () => {
      await harness.call('testWebhook');
      expect(get.calls.count()).toBe(1);
      expect(toast.showInfoToastBottom.calls.any()).toBeTrue();

      get.and.rejectWith(new Error('offline'));
      await harness.call('testWebhook');
      expect(harness.showMessage.calls.mostRecent().args).toEqual([
        'BREW_BY_WEIGHT_WEBHOOK.TEST_FAILED',
        undefined,
        undefined,
        true,
      ]);
    });

    it('says the address answered with an error and names the status', async () => {
      get.and.callFake(() =>
        Promise.resolve(new Response('', { status: 404 })),
      );
      toast.showInfoToastBottom.calls.reset();

      await harness.call('testWebhook');

      expect(toast.showInfoToastBottom.calls.any()).toBeFalse();
      expect(harness.showMessage.calls.mostRecent()?.args).toEqual([
        'The webhook answered with an error (status 404). Check the URL.',
      ]);
    });

    const titles = () =>
      [...harness.element.querySelectorAll('app-section-title')].map((each) =>
        each.textContent.trim(),
      );

    it('parts the connection from the stop at weight', async () => {
      expect(titles()).toEqual([
        harness.t('DEVICES.SECTION.CONNECTION'),
        harness.t('PREPARATION_MACHINE_STOP_AT_WEIGHT'),
      ]);

      await harness.field<SettingsEditor>('editor').change({
        brew_by_weight_webhook: { active: false },
      });
      await harness.settle();

      expect(titles()).toEqual([harness.t('DEVICES.SECTION.CONNECTION')]);
    });

    it('says what it is for and when it does not fire', () => {
      const text = harness.element.textContent;
      expect(text).toContain(
        harness.t('BREW_BY_WEIGHT_WEBHOOK.ACTIVATE_TOOLTIP'),
      );
      expect(text).toContain(harness.t('BREW_BY_WEIGHT_WEBHOOK.NOT_FIRING'));
    });

    it('sets the default target weight with a stepper, which switches it off', async () => {
      const name = harness.t('BREW_BY_WEIGHT_WEBHOOK.DEFAULT_TARGET_WEIGHT');
      const field = harness.stepper(name);
      expect(field.id).toBe('webhook.defaultTargetWeight');

      await harness.typeInto(field, '36,5');
      expect(harness.stored().brew_by_weight_webhook.defaultTargetWeight).toBe(
        36.5,
      );

      harness.element
        .querySelector<HTMLButtonElement>('app-stepper .switch-off')
        .click();
      await harness.settle();
      expect(harness.stored().brew_by_weight_webhook.defaultTargetWeight).toBe(
        0,
      );
      expect(harness.stepper(name).value).toBe(harness.t('STEPPER.VALUE_OFF'));
    });

    it('reads a default target weight stored as text', async () => {
      await harness.field<SettingsEditor>('editor').change({
        brew_by_weight_webhook: { defaultTargetWeight: '38' as never },
      });
      await harness.settle();

      expect(
        harness.stepper(
          harness.t('BREW_BY_WEIGHT_WEBHOOK.DEFAULT_TARGET_WEIGHT'),
        ).value,
      ).toBe('38.0');
    });

    it('shows the learned lag of the predictive stop as its card and resets it', async () => {
      await harness.field<SettingsEditor>('editor').change({
        brew_by_weight_webhook: { predictiveMode: true, learnedLagTime: 0.65 },
      });
      await harness.settle();
      const card = () => harness.element.querySelector('app-lag-card');
      const reset = () => card()?.querySelector<HTMLButtonElement>('.text');
      expect(card().querySelector('h3').textContent).toContain(
        'Lag 0.65\u00a0s',
      );
      expect(reset().textContent.trim()).toBe('Reset to 0.50\u00a0s');
      const focus = spyOn(HTMLElement.prototype, 'focus');

      reset().click();
      await harness.settle();

      expect(harness.stored().brew_by_weight_webhook.learnedLagTime).toBe(0.5);
      expect(reset()).toBeNull();
      // The button goes; the focus moves to the lag instead of being lost.
      // The spy sees every focus in the test window, so a late focus from
      // another component may come last; check that the card got it.
      expect(focus.calls.all().map((call) => call.object)).toContain(card());
      expect(toast.showUndoToast.calls.mostRecent().args).toEqual([
        'PREPARATION_MACHINE_LAG_RESET_UNDO',
        { seconds: '0.50\u00a0s' },
      ]);
    });

    it('takes a reset of the learned lag back with Undo', async () => {
      toast.showUndoToast.and.resolveTo(true);
      await harness.field<SettingsEditor>('editor').change({
        brew_by_weight_webhook: { predictiveMode: true, learnedLagTime: 0.65 },
      });
      await harness.settle();

      await harness.call('resetLag');
      await harness.settle();

      expect(harness.stored().brew_by_weight_webhook.learnedLagTime).toBe(0.65);
      expect(toast.announceUndone.calls.count()).toBeGreaterThan(0);
    });

    it('shows a stored lag of 0 s as the stop uses it', async () => {
      // Installations before 0.5 s became the start value stored 0; the
      // stop always read it as 0 s.
      await harness.field<SettingsEditor>('editor').change({
        brew_by_weight_webhook: { predictiveMode: true, learnedLagTime: 0 },
      });
      await harness.settle();

      expect(harness.element.textContent).toContain('Lag 0.00\u00a0s');
    });

    it('shows no lag without the predictive stop', () => {
      expect(harness.element.querySelector('app-lag-card')).toBeNull();
    });

    it('tests nothing without an address', async () => {
      await harness.field<SettingsEditor>('editor').change({
        brew_by_weight_webhook: { url: ' ' },
      });

      await harness.call('testWebhook');

      expect(get.calls.any()).toBeFalse();
    });
  });

  describe('speech', () => {
    const production = environment.production;
    let harness: SectionHarness<SettingsSpeechComponent>;
    const speech = jasmine.createSpyObj<TextToSpeechService>(
      'TextToSpeechService',
      ['speak', 'speakInFull'],
    );

    beforeEach(() => {
      // pnpm e2e serves the development build, which keeps pitch and rate.
      environment.production = false;
      harness = new SectionHarness(SettingsSpeechComponent, [
        { provide: TextToSpeechService, useValue: speech },
      ]);
      harness.configure();
    });

    afterEach(() => {
      environment.production = production;
    });

    /** The hints and the labels of the sliders. */
    function shown(): string[] {
      return [
        ...[...harness.element.querySelectorAll('p')].map((each) =>
          each.textContent.trim(),
        ),
        ...[...harness.element.querySelectorAll('ion-range')].map(
          (each) => each.label ?? '',
        ),
      ];
    }

    function state(key: string): string | undefined {
      return harness.switch(harness.t(key))?.getAttribute('aria-checked');
    }

    async function openSpeech(): Promise<void> {
      await harness.render();
      await harness.tap(harness.switch(harness.t('TEXT_TO_SPEECH.ACTIVATE')));
    }

    /** The value a stepper of a brew value shows. */
    function stepped(key: string): string | undefined {
      return harness.stepper(harness.t(key))?.value;
    }

    it('on Android offers each brew value with its interval, the hints and the voice', async () => {
      harness.platforms = ['android'];
      await openSpeech();

      expect(stepped('SETTINGS_STEPPER.SPEAK_WEIGHT')).toBe('500');
      expect(state('TEXT_TO_SPEECH.WHOLE_GRAMS')).toBe('false');
      expect(stepped('SETTINGS_STEPPER.SPEAK_BREW_TIME')).toBe('5');
      expect(state('TEXT_TO_SPEECH.BREW_START_END')).toBe('true');
      expect(shown()).toEqual(
        jasmine.arrayContaining([
          harness.t('TEXT_TO_SPEECH.ANDROID_RATE_HINT'),
          harness.t('TEXT_TO_SPEECH.SCREEN_READER_HINT'),
          harness.t('TEXT_TO_SPEECH.PITCH'),
          harness.t('TEXT_TO_SPEECH.RATE'),
        ]),
      );
    });

    it('keeps whole grams with the weight and the Android hint while anything is said', async () => {
      harness.platforms = ['android'];
      await openSpeech();

      await harness.typeInto(
        harness.stepper(harness.t('SETTINGS_STEPPER.SPEAK_BREW_TIME')),
        '0',
      );
      expect(harness.stored().text_to_speech_brew_time).toBeFalse();
      expect(harness.stored().text_to_speech_brew_time_interval).toBe(5);

      await harness.typeInto(
        harness.stepper(harness.t('SETTINGS_STEPPER.SPEAK_WEIGHT')),
        harness.t('STEPPER.VALUE_OFF'),
      );
      expect(harness.stored().text_to_speech_weight).toBeFalse();
      expect(harness.switch(harness.t('TEXT_TO_SPEECH.WHOLE_GRAMS'))).toBe(
        undefined,
      );
      expect(shown()).toContain(harness.t('TEXT_TO_SPEECH.ANDROID_RATE_HINT'));

      await harness.tap(
        harness.switch(harness.t('TEXT_TO_SPEECH.BREW_START_END')),
      );
      expect(shown()).not.toContain(
        harness.t('TEXT_TO_SPEECH.ANDROID_RATE_HINT'),
      );
    });

    it('on iOS shows no hint on the Android rate', async () => {
      harness.platforms = ['ios'];
      await openSpeech();

      expect(shown()).not.toContain(
        harness.t('TEXT_TO_SPEECH.ANDROID_RATE_HINT'),
      );
    });

    it('offers the pitch the voice takes and shows a stored one out of it at the nearest', async () => {
      harness.given({ text_to_speech_pitch: 3 });
      await openSpeech();

      const pitch = harness.element.querySelector('ion-range#speech\\.pitch');
      expect(pitch.getAttribute('min')).toBe('0.5');
      expect(pitch.getAttribute('max')).toBe('2');
      expect(pitch.querySelector('[slot="end"]').textContent.trim()).toBe('2');
      expect(harness.stored().text_to_speech_pitch).toBe(3);
    });

    it('leaves pitch and rate to the device in a store build', async () => {
      environment.production = true;
      await openSpeech();

      expect(shown()).not.toContain(harness.t('TEXT_TO_SPEECH.PITCH'));
    });

    it('says every test number in full and in order', async () => {
      await harness.render();

      harness.call('testSpeak');

      expect(speech.speakInFull.calls.allArgs()).toEqual([
        ['182.5', '28', '1072', '1.2', '0.1', '203.5'],
      ]);
      expect(speech.speak.calls.any()).toBeFalse();
    });
  });

  describe('AI provider', () => {
    let harness: SectionHarness<SettingsAiComponent>;
    let nano: jasmine.SpyObj<GeminiNano>;
    let appleReadiness: jasmine.Spy;

    // The plugin loads its web part on the first call, which takes longer than rendering waits.
    beforeAll(() => CapgoLLM.getReadiness());

    beforeEach(() => {
      nano = jasmine.createSpyObj<GeminiNano>('GeminiNano', {
        status: Promise.resolve('available'),
        download: Promise.resolve(),
      });
      appleReadiness = spyOn(
        CapgoLLMWeb.prototype,
        'getReadiness',
      ).and.resolveTo({ readiness: 'ready' });
      harness = new SectionHarness(SettingsAiComponent, [
        { provide: GEMINI_NANO, useValue: nano },
      ]);
      harness.configure();
      harness.given({
        ai_provider: AI_PROVIDER_ENUM.ANTHROPIC,
        cloud_ai_api_key: 'key',
      });
    });

    function placeholder(): string {
      return harness.element.querySelector<HTMLIonInputElement>(
        'ion-input[name="cloud_ai_model"]',
      ).placeholder;
    }

    it('suggests a model of the provider', async () => {
      await harness.render();

      expect(placeholder()).toBe('claude-sonnet-4-20250514');
    });

    async function offeredProviders(): Promise<unknown[]> {
      await harness.render();
      await harness.choose(harness.t('AI_PROVIDER'));
      return harness.offered().options.map(({ value }) => value);
    }

    it('offers no on-device model outside the app', async () => {
      const offered = await offeredProviders();

      expect(offered.length).toBe(7);
      expect(offered).not.toContain(AI_PROVIDER_ENUM.APPLE_INTELLIGENCE);
      expect(offered).not.toContain(AI_PROVIDER_ENUM.GEMINI_NANO);
    });

    it('offers Apple Intelligence on an iPhone that has it, also while it is off', async () => {
      harness.platforms = ['ios', 'capacitor'];
      appleReadiness.and.resolveTo({
        readiness: 'Apple Intelligence is not enabled',
      });

      const offered = await offeredProviders();

      expect(offered.length).toBe(8);
      expect(offered).toContain(AI_PROVIDER_ENUM.APPLE_INTELLIGENCE);
    });

    it('hides Apple Intelligence on iPhones without it', async () => {
      harness.platforms = ['ios', 'capacitor'];
      appleReadiness.and.resolveTo({
        readiness: 'Device is not eligible for Apple Intelligence',
      });

      expect(await offeredProviders()).not.toContain(
        AI_PROVIDER_ENUM.APPLE_INTELLIGENCE,
      );
    });

    it('offers Gemini Nano in the Android app where the device has it', async () => {
      harness.platforms = ['android', 'capacitor'];

      const offered = await offeredProviders();

      expect(offered).toContain(AI_PROVIDER_ENUM.GEMINI_NANO);
      expect(offered).not.toContain(AI_PROVIDER_ENUM.APPLE_INTELLIGENCE);
    });

    it('offers Gemini Nano while its model still has to be downloaded', async () => {
      harness.platforms = ['android', 'capacitor'];
      nano.status.and.resolveTo('downloadable');

      expect(await offeredProviders()).toContain(AI_PROVIDER_ENUM.GEMINI_NANO);
    });

    it('hides Gemini Nano on Android devices without it, such as a Pixel 2 XL', async () => {
      harness.platforms = ['android', 'capacitor'];
      nano.status.and.resolveTo('unavailable');

      expect(await offeredProviders()).not.toContain(
        AI_PROVIDER_ENUM.GEMINI_NANO,
      );
    });

    it('hides Gemini Nano when the device cannot tell', async () => {
      harness.platforms = ['android', 'capacitor'];
      nano.status.and.rejectWith(new Error('AICore not installed'));

      expect(await offeredProviders()).not.toContain(
        AI_PROVIDER_ENUM.GEMINI_NANO,
      );
    });

    it('never asks for Gemini Nano outside the Android app', async () => {
      harness.platforms = ['ios', 'capacitor'];

      expect(await offeredProviders()).not.toContain(
        AI_PROVIDER_ENUM.GEMINI_NANO,
      );
      expect(nano.status).not.toHaveBeenCalled();
    });

    it('names a chosen Gemini Nano and asks for no key', async () => {
      harness.given({ ai_provider: AI_PROVIDER_ENUM.GEMINI_NANO });

      await harness.render();

      expect(
        accessibleName(harness.choiceRow(harness.t('AI_PROVIDER'))),
      ).toContain('Gemini Nano (on-device)');
      expect(
        harness.element.querySelector('ion-input[name="cloud_ai_api_key"]'),
      ).toBeNull();
    });

    it('stores the model chosen in the list', async () => {
      await harness.render();
      harness.modal.onWillDismiss.and.resolveTo({ data: { modelId: 'm1' } });

      await harness.call('openModelPicker');
      await harness.fixture.whenStable();

      expect(harness.modalCtrl.create.calls.mostRecent().args).toEqual([
        jasmine.objectContaining({
          componentProps: {
            provider: AI_PROVIDER_ENUM.ANTHROPIC,
            apiKey: 'key',
            baseUrl: harness.initial.cloud_ai_base_url,
          },
        }),
      ]);
      expect(harness.stored().cloud_ai_model).toBe('m1');
    });

    it('keeps the model when the list is closed', async () => {
      await harness.render();
      const writes = harness.db.writes('SETTINGS');

      await harness.call('openModelPicker');

      expect(harness.db.writes('SETTINGS')).toBe(writes);
    });
  });
});
