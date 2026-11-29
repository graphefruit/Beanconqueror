import { of } from 'rxjs';

import { Settings } from '../../classes/settings/settings';
import { FakeSettingsStore } from '../../test-utils/fake-settings-store';
import { AppComponent } from '../app.component';

interface Start {
  __setDeviceLanguage: () => Promise<void>;
  initialDataTrackings: () => Promise<void>;
}

/** The writes of the start on their own, with what they use stubbed. */
/** `sent` is what sending the first data resolves, nothing when it is off. */
function start(
  settings: Settings,
  sent: { value: boolean | void } = { value: true },
) {
  const steps: string[] = [];
  const store = new FakeSettingsStore();
  const showMessage = jasmine
    .createSpy('showMessage')
    .and.callFake(() => steps.push('message'));
  const empty = { getAllEntries: () => [], getRawEntries: () => [] };
  const component = Object.assign(Object.create(AppComponent.prototype), {
    settingsStore: store,
    uiSettingsStorage: { getSettings: () => settings },
    platform: { is: () => false },
    uiLog: jasmine.createSpyObj('UILog', ['log', 'info', 'error']),
    _translate: {
      use: (language: string) => {
        steps.push(`use ${language}`);
        return of(undefined);
      },
    },
    uiHelper: { setMomentLocale: () => undefined },
    uiAlert: {
      showMessage,
      showLoadingSpinner: () => steps.push('spinner'),
      hideLoadingSpinner: () => steps.push('spinner hidden'),
    },
    uiAnalytics: {
      trackBulkContentImpressions: () => {
        steps.push('track');
        return Promise.resolve(sent.value);
      },
    },
    uiBeanStorage: empty,
    uiMillStorage: empty,
    uiPreparationStorage: empty,
    uiWaterStorage: empty,
    uiBrewStorage: empty,
  }) as Start;
  return { component, store, steps, showMessage };
}

function withFields(fields: Partial<Settings>): Settings {
  return Object.assign(new Settings(), fields);
}

describe('AppComponent settings written at the start', () => {
  it('saves the default language after it is in use', async () => {
    const { component, store, steps, showMessage } = start(
      withFields({ language: '' }),
    );

    await component.__setDeviceLanguage();

    expect(store.writes).toEqual([{ language: 'en' }]);
    expect(steps).toEqual(['use en']);
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('tells in the language in use when the language was not saved', async () => {
    const { component, store, steps } = start(withFields({ language: '' }));
    store.fail = true;

    await component.__setDeviceLanguage();

    expect(steps).toEqual(['use en', 'message']);
  });

  it('writes nothing when a language is stored', async () => {
    const { component, store, steps } = start(withFields({ language: 'de' }));

    await component.__setDeviceLanguage();

    expect(store.writes).toEqual([]);
    expect(steps).toEqual(['use de']);
  });

  const toTrack = () =>
    withFields({
      matomo_analytics: true,
      matomo_initial_data_tracked: false,
    });

  it('marks the first data as tracked once it was sent', async () => {
    const { component, store, steps } = start(toTrack());

    await component.initialDataTrackings();

    expect(store.writes).toEqual([{ matomo_initial_data_tracked: true }]);
    expect(steps).toEqual(['spinner', 'track', 'spinner hidden']);
  });

  it('does not mark the first data as tracked when it was not sent', async () => {
    const { component, store } = start(toTrack(), { value: undefined });

    await component.initialDataTrackings();

    expect(store.writes).toEqual([]);
  });

  it('tells after the spinner when the mark was not saved', async () => {
    const { component, store, steps, showMessage } = start(toTrack());
    store.fail = true;

    await component.initialDataTrackings();

    expect(steps).toEqual(['spinner', 'track', 'spinner hidden', 'message']);
    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
  });
});
