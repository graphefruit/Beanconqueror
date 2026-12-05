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
    const detailPreparation = jasmine
      .createSpy('detailPreparation')
      .and.resolveTo();
    const trackEvent = jasmine.createSpy('trackEvent');
    const error = jasmine.createSpy('error');
    const component = Object.assign(Object.create(AppComponent.prototype), {
      uiLog: { error },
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
      uiPreparationHelper: { detailPreparation },
    }) as { __checkStartupView: () => Promise<void> };
    return { component, navigate, detailPreparation, trackEvent, error };
  }
  const sanremo = {
    config: { uuid: 'espresso' },
    type: PREPARATION_TYPES.SANREMO_YOU,
    finished: false,
    connectedPreparationDevice: { type: PreparationDeviceType.SANREMO_YOU },
  };

  it('opens the method of the connected Sanremo YOU over Home', async () => {
    const { component, navigate, detailPreparation, trackEvent } =
      startComponent(STARTUP_VIEW_ENUM.SANREMO_YOU, [sanremo]);

    await component.__checkStartupView();

    expect(navigate).toHaveBeenCalledOnceWith(['/home/dashboard'], {
      replaceUrl: true,
    });
    expect(detailPreparation).toHaveBeenCalledOnceWith(sanremo);
    // The tracking keeps sending only the number of the view.
    expect(trackEvent.calls.mostRecent().args[2]).toBe('4');
  });

  it('goes on with the start while the method stays open', async () => {
    const { component, detailPreparation } = startComponent(
      STARTUP_VIEW_ENUM.SANREMO_YOU,
      [sanremo],
    );
    // The detail resolves only when it is closed.
    detailPreparation.and.returnValue(new Promise(() => undefined));
    let done = false;
    void component.__checkStartupView().then(() => (done = true));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(detailPreparation).toHaveBeenCalledOnceWith(sanremo);
    expect(done).toBeTrue();
  });

  it('reports a method that could not open, and the start goes on', async () => {
    const { component, detailPreparation, error } = startComponent(
      STARTUP_VIEW_ENUM.SANREMO_YOU,
      [sanremo],
    );
    detailPreparation.and.rejectWith(new Error('no modal'));

    await component.__checkStartupView();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(error).toHaveBeenCalled();
  });

  it('opens Home while no Sanremo YOU has a connection', async () => {
    const { component, navigate, detailPreparation } = startComponent(
      STARTUP_VIEW_ENUM.SANREMO_YOU,
      [{ ...sanremo, finished: true }],
    );

    await component.__checkStartupView();

    expect(navigate).toHaveBeenCalledOnceWith(['/home/dashboard'], {
      replaceUrl: true,
    });
    expect(detailPreparation).not.toHaveBeenCalled();
  });
});
