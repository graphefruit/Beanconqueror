import { NEVER, Subject } from 'rxjs';

import { AI_PROVIDER_ENUM } from '../../../../enums/settings/aiProvider';
import { VISUALIZER_SERVER_ENUM } from '../../../../enums/settings/visualizerServer';
import { WEBHOOK_AUTH_TYPE_ENUM } from '../../../../enums/settings/webhookAuthType';
import { environment } from '../../../../environments/environment';
import { TextToSpeechService } from '../../../../services/textToSpeech/text-to-speech.service';
import { ThemeService } from '../../../../services/theme/theme.service';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIExcel } from '../../../../services/uiExcel';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIHelper } from '../../../../services/uiHelper';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UIToast } from '../../../../services/uiToast';
import { VisualizerService } from '../../../../services/visualizerService/visualizer-service.service';
import { BackupCommands } from '../../../../stores/settings/backup-commands';
import { accessibleName } from '../../../../test-utils/accessible-name';
import { SectionHarness } from '../../../../test-utils/settings-section-harness';
import { SettingsEditor } from '../../settings-editor';
import { SettingsAiComponent } from '../settings-ai.component';
import { SettingsArchiveComponent } from '../settings-archive.component';
import { SettingsDataComponent } from '../settings-data.component';
import { SettingsFeaturesComponent } from '../settings-features.component';
import { SettingsHapticComponent } from '../settings-haptic.component';
import { SettingsSpeechComponent } from '../settings-speech.component';
import { SettingsStatisticsComponent } from '../settings-statistics.component';
import { SettingsVisualizerComponent } from '../settings-visualizer.component';
import { SettingsWebhookComponent } from '../settings-webhook.component';

describe('settings sections of the general tab', () => {
  describe('switches', () => {
    for (const [section, key, title] of [
      [
        SettingsFeaturesComponent,
        'freeze_coffee_beans',
        'ACTIVE_BEAN_FREEZING_FEATURE',
      ],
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

        await harness.tap(harness.checkbox(harness.t(title)));

        expect(harness.stored()[key]).toBe(!harness.initial[key]);
      });
    }

    it('show archived green beans with their own switch', async () => {
      const harness = new SectionHarness(SettingsArchiveComponent);
      harness.configure();
      harness.given({ show_roasting_section: true });
      await harness.render();

      await harness.tap(
        harness.checkbox(harness.t('PAGE_SETTINGS_SHOW_ARCHIVED_GREEN_BEANS')),
      );

      expect(harness.stored().show_archived_green_beans).toBeFalse();
      expect(harness.stored().show_archived_mills).toBeTrue();
    });

    it('name the archive checkboxes of the statistics after their section', async () => {
      const harness = new SectionHarness(SettingsStatisticsComponent);
      harness.configure();
      await harness.render();
      const section = harness.t('PAGE_SETTINGS_MANAGE_STATISTICS');

      for (const key of [
        'PAGE_SETTINGS_SHOW_ARCHIVED_PREPARATIONS',
        'PAGE_SETTINGS_SHOW_ARCHIVED_MILLS',
      ]) {
        expect(harness.checkbox(`${harness.t(key)}, ${section}`))
          .withContext(key)
          .toBeDefined();
      }
      await harness.tap(
        harness.checkbox(
          `${harness.t('PAGE_SETTINGS_SHOW_ARCHIVED_MILLS')}, ${section}`,
        ),
      );
      expect(harness.stored().statistics.show_archived_mills).toBeFalse();
    });
  });

  describe('data', () => {
    for (const language of ['en', 'de'] as const) {
      for (const platform of ['android', 'ios']) {
        it(`on ${platform} says with each export in ${language} that the file contains your data`, async () => {
          const harness = new SectionHarness(SettingsDataComponent, [
            { provide: BackupCommands, useValue: {} },
            { provide: UIAnalytics, useValue: {} },
            { provide: UIExcel, useValue: {} },
            { provide: UIFileHelper, useValue: {} },
            { provide: UIHelper, useValue: {} },
            { provide: ThemeService, useValue: {} },
            {
              provide: UIPreparationStorage,
              useValue: { getAllEntries: () => [], attachOnEvent: () => NEVER },
            },
          ]);
          harness.platforms = ['capacitor', platform];
          harness.configure();
          await harness.render(language);
          const exports = [
            ...harness.element.querySelectorAll('ion-item'),
          ].filter((item) =>
            [
              harness.t('EXPORT'),
              harness.t('FULL_EXPORT_TO_DIRECTORY'),
            ].includes(
              item.querySelector('.field-label')?.textContent.trim() ?? '',
            ),
          );

          expect(exports.length).toBe(2);
          for (const item of exports) {
            // Part of the item's name, so the screen reader reads it with the export.
            expect(accessibleName(item)).toContain(
              harness.t('EXPORT_PRIVACY_HINT'),
            );
          }
        });
      }
    }
  });

  describe('visualizer', () => {
    let harness: SectionHarness<SettingsVisualizerComponent>;
    let brews: {
      flow_profile: string;
      customInformation: { visualizer_id: string };
    }[];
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

    it('offers to upload the brews visualizer.coffee does not have', async () => {
      expect(brewsToUpload()).toBe('2');

      brews[0].customInformation.visualizer_id = 'v1';
      brewEvents.next();
      await harness.settle();

      expect(brewsToUpload()).toBe('1');
    });

    it('takes the address of visualizer.coffee with that server', async () => {
      harness.call('changeServer', VISUALIZER_SERVER_ENUM.VISUALIZER);
      await harness.fixture.whenStable();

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
    let get: jasmine.Spy;
    const toast = jasmine.createSpyObj<UIToast>('UIToast', {
      showInfoToastBottom: Promise.resolve(),
    });

    beforeEach(async () => {
      harness = new SectionHarness(SettingsWebhookComponent, [
        { provide: UIToast, useValue: toast },
      ]);
      harness.configure();
      const settings = harness.initial;
      settings.brew_by_weight_webhook.active = true;
      settings.brew_by_weight_webhook.url = '192.168.1.50/off';
      settings.brew_by_weight_webhook.authType = WEBHOOK_AUTH_TYPE_ENUM.BEARER;
      await harness.render();
      get = jasmine.createSpy('get').and.resolveTo({});
      Object.assign(harness.component, { http: { get } });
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

    /** The labels of the sliders, their values and the hints. */
    function shown(): string[] {
      return [
        ...harness.element.querySelectorAll('p, .ion-label[slot="end"]'),
      ].map((each) => each.textContent.trim());
    }

    function state(key: string): string | undefined {
      return harness.checkbox(harness.t(key))?.getAttribute('aria-checked');
    }

    async function openSpeech(): Promise<void> {
      await harness.render();
      await harness.tap(harness.checkbox(harness.t('TEXT_TO_SPEECH.ACTIVATE')));
    }

    it('on Android offers a switch for each brew value as before, with the hints and the voice', async () => {
      harness.platforms = ['android'];
      await openSpeech();

      expect(state('TEXT_TO_SPEECH.WEIGHT')).toBe('true');
      expect(state('TEXT_TO_SPEECH.WHOLE_GRAMS')).toBe('false');
      expect(state('TEXT_TO_SPEECH.BREW_TIME')).toBe('true');
      expect(state('TEXT_TO_SPEECH.BREW_START_END')).toBe('true');
      expect(shown()).toEqual(
        jasmine.arrayContaining([
          harness.t('TEXT_TO_SPEECH.SPEAK_EVERY_MS'),
          harness.t('TEXT_TO_SPEECH.BREW_TIME_EVERY'),
          '5 s',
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

      await harness.tap(
        harness.checkbox(harness.t('TEXT_TO_SPEECH.BREW_TIME')),
      );
      expect(shown()).not.toContain(
        harness.t('TEXT_TO_SPEECH.BREW_TIME_EVERY'),
      );

      await harness.tap(harness.checkbox(harness.t('TEXT_TO_SPEECH.WEIGHT')));
      expect(harness.checkbox(harness.t('TEXT_TO_SPEECH.WHOLE_GRAMS'))).toBe(
        undefined,
      );
      expect(shown()).toContain(harness.t('TEXT_TO_SPEECH.ANDROID_RATE_HINT'));

      await harness.tap(
        harness.checkbox(harness.t('TEXT_TO_SPEECH.BREW_START_END')),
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

      const pitch = harness.element.querySelectorAll('ion-range')[2];
      expect(pitch.getAttribute('min')).toBe('0.5');
      expect(pitch.getAttribute('max')).toBe('2');
      expect(pitch.querySelector('.ion-label').textContent.trim()).toBe('2');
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

    beforeEach(() => {
      harness = new SectionHarness(SettingsAiComponent);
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

    it('offers Apple Intelligence only in the iOS app', async () => {
      await harness.render();
      expect(harness.element.innerHTML).not.toContain(
        'AI_PROVIDER_APPLE_INTELLIGENCE',
      );
      harness.fixture.destroy();

      harness.platforms = ['ios', 'capacitor'];
      const translate = await harness.render();
      expect(translate.querySelectorAll('ion-select-option').length).toBe(8);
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
