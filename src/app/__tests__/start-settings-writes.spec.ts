import { Settings } from '../../classes/settings/settings';
import { FakeSettingsStore } from '../../test-utils/fake-settings-store';
import { AppComponent } from '../app.component';

interface Start {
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
    uiLog: jasmine.createSpyObj('UILog', ['log', 'info', 'error']),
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
