import { PreparationDeviceType } from '../../classes/preparationDevice';
import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import { STARTUP_VIEW_ENUM } from '../../enums/settings/startupView';
import { AppComponent } from '../app.component';

describe('AppComponent start view', () => {
  function startComponent(
    view: STARTUP_VIEW_ENUM,
    preparations: readonly object[],
  ) {
    const navigate = jasmine.createSpy('navigate').and.resolveTo(true);
    const trackEvent = jasmine.createSpy('trackEvent');
    const component = Object.assign(Object.create(AppComponent.prototype), {
      router: { navigate },
      uiSettingsStorage: { getSettings: () => ({ startup_view: view }) },
      uiAnalytics: { trackEvent },
      uiPreparationStorage: {
        getAllEntries: () => preparations,
        getByUUID: (uuid: string) =>
          preparations.find(
            (entry) =>
              (entry as { config: { uuid: string } }).config.uuid === uuid,
          ),
      },
    }) as { __checkStartupView: () => Promise<void> };
    return { component, navigate, trackEvent };
  }
  const sanremo = {
    config: { uuid: 'espresso' },
    type: PREPARATION_TYPES.SANREMO_YOU,
    finished: false,
    connectedPreparationDevice: { type: PreparationDeviceType.SANREMO_YOU },
  };

  it('opens the machine page of the connected Sanremo YOU', async () => {
    const { component, navigate, trackEvent } = startComponent(
      STARTUP_VIEW_ENUM.SANREMO_YOU,
      [sanremo],
    );

    await component.__checkStartupView();

    expect(navigate).toHaveBeenCalledOnceWith(
      ['/home/profile/preparations', 'espresso', 'machine'],
      { replaceUrl: true },
    );
    // The tracking keeps sending only the number of the view.
    expect(trackEvent.calls.mostRecent().args[2]).toBe('4');
  });

  it('opens Home while no Sanremo YOU has a connection', async () => {
    const { component, navigate } = startComponent(
      STARTUP_VIEW_ENUM.SANREMO_YOU,
      [{ ...sanremo, finished: true }],
    );

    await component.__checkStartupView();

    expect(navigate).toHaveBeenCalledOnceWith(['/home/dashboard'], {
      replaceUrl: true,
    });
  });
});
