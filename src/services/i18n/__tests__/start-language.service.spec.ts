import moment from 'moment';
import { Observable, of, throwError } from 'rxjs';

import { Settings } from '../../../classes/settings/settings';
import { FakeSettingsStore } from '../../../test-utils/fake-settings-store';
import { StartLanguageService } from '../start-language.service';

interface Language {
  useDeviceLanguage: () => Promise<void>;
  setDeviceLanguage: () => Promise<void>;
}

/** `use` is what the texts of a language resolve; it records the language. */
function language(
  settings: Settings,
  use: (language: string) => Observable<unknown> = () => of(undefined),
  device = false,
) {
  const steps: string[] = [];
  const store = new FakeSettingsStore();
  const uiLog = jasmine.createSpyObj('UILog', ['log', 'info', 'error']);
  const showMessage = jasmine
    .createSpy('showMessage')
    .and.callFake(() => steps.push('message'));
  const service = Object.assign(Object.create(StartLanguageService.prototype), {
    settingsStore: store,
    uiSettingsStorage: { getSettings: () => settings },
    platform: { is: () => device },
    uiLog,
    translate: {
      use: (lang: string) => {
        steps.push(`use ${lang}`);
        return use(lang);
      },
    },
    uiHelper: { setMomentLocale: () => undefined },
    uiAlert: { showMessage },
  });
  return {
    service: service as Language,
    store,
    steps,
    showMessage,
    uiLog,
  };
}

function withFields(fields: Partial<Settings>): Settings {
  return Object.assign(new Settings(), fields);
}

describe('StartLanguageService', () => {
  // The English fallback sets the global moment locale.
  let locale: string;
  beforeEach(() => (locale = moment.locale()));
  afterEach(() => moment.locale(locale));

  it('saves the default language after it is in use', async () => {
    const { service, store, steps, showMessage } = language(
      withFields({ language: '' }),
    );

    await service.setDeviceLanguage();

    expect(store.writes).toEqual([{ language: 'en' }]);
    expect(steps).toEqual(['use en']);
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('tells in the language in use when the language was not saved', async () => {
    const { service, store, steps } = language(withFields({ language: '' }));
    store.fail = true;

    await service.setDeviceLanguage();

    expect(steps).toEqual(['use en', 'message']);
  });

  it('writes nothing when a language is stored', async () => {
    const { service, store, steps } = language(withFields({ language: 'de' }));

    await service.setDeviceLanguage();

    expect(store.writes).toEqual([]);
    expect(steps).toEqual(['use de']);
  });

  it('rejects when the language cannot be used', async () => {
    const { service } = language(withFields({ language: 'de' }), () =>
      throwError(() => new Error('no texts')),
    );

    await expectAsync(service.setDeviceLanguage()).toBeRejectedWithError(
      'no texts',
    );
  });

  it('falls back to English when the language cannot be used', async () => {
    const { service, steps, uiLog } = language(
      withFields({ language: 'de' }),
      (lang) =>
        lang === 'de' ? throwError(() => new Error('no texts')) : of({}),
    );

    await service.useDeviceLanguage();

    expect(steps).toEqual(['use de', 'use en']);
    expect(moment.locale()).toBe('en');
    expect(uiLog.error).toHaveBeenCalledOnceWith(
      'Language could not be set, using English',
      jasmine.objectContaining({ message: 'no texts' }),
    );
  });

  it('resolves when even the English texts cannot be loaded', async () => {
    const { service, uiLog } = language(withFields({ language: 'de' }), () =>
      throwError(() => new Error('no texts')),
    );

    await expectAsync(service.useDeviceLanguage()).toBeResolved();

    expect(uiLog.error).toHaveBeenCalledWith(
      'English texts could not be loaded',
      jasmine.objectContaining({ message: 'no texts' }),
    );
  });

  describe('on a device', () => {
    beforeEach(() =>
      spyOnProperty(navigator, 'language').and.returnValue('de_DE'),
    );

    it('uses and saves the language of the system when none is stored', async () => {
      const { service, store, steps } = language(
        withFields({ language: '' }),
        undefined,
        true,
      );

      await service.setDeviceLanguage();

      expect(steps).toEqual(['use de']);
      expect(store.writes).toEqual([{ language: 'de' }]);
    });

    it('uses the stored language and writes nothing', async () => {
      const { service, store, steps } = language(
        withFields({ language: 'fr' }),
        undefined,
        true,
      );

      await service.setDeviceLanguage();

      expect(steps).toEqual(['use fr']);
      expect(store.writes).toEqual([]);
    });

    it('uses English without saving it when the system language fails', async () => {
      const { service, store, steps } = language(
        withFields({ language: '' }),
        (lang) =>
          lang === 'de' ? throwError(() => new Error('no texts')) : of({}),
        true,
      );

      await service.setDeviceLanguage();

      expect(steps).toEqual(['use de', 'use en']);
      expect(store.writes).toEqual([]);
      expect(moment.locale()).toBe('en');
    });

    it('uses and saves English when the stored language fails', async () => {
      const { service, store, steps } = language(
        withFields({ language: 'fr' }),
        (lang) =>
          lang === 'fr' ? throwError(() => new Error('no texts')) : of({}),
        true,
      );

      await service.setDeviceLanguage();

      expect(steps).toEqual(['use fr', 'use en']);
      expect(store.writes).toEqual([{ language: 'en' }]);
    });
  });
});
