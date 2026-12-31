import { EMPTY } from 'rxjs';

import { Logger } from '../../classes/devices';
import { createMockUILog } from '../../test-utils';
import { AppComponent } from '../app.component';

/** The fields of the component that hold a collection. */
const STORAGES = [
  'uiBeanStorage',
  'uiPreparationStorage',
  'uiSettingsStorage',
  'uiBrewStorage',
  'uiMillStorage',
  'uiVersionStorage',
  'uiGreenBeanStorage',
  'uiRoastingMachineStorage',
  'uiWaterStorage',
  'uiVesselStorage',
  'uiAccessoryStorage',
  'uiGraphStorage',
  'uiBaristamodeBrewStorage',
];

describe('Reading the collections at the start', () => {
  /**
   * Starts the app in the browser over collections that note when they are
   * read; `unreadable` never gets ready.
   */
  async function start(unreadable?: string) {
    const steps: string[] = [];
    spyOn(Logger, 'attachOnLog').and.returnValue(EMPTY);
    spyOn(Logger, 'disableLog');
    const ended = new Promise<string>((resolve) => {
      const component = Object.assign(
        Object.create(AppComponent.prototype) as {
          __appReady: () => void;
        },
        {
          platform: { ready: () => Promise.resolve(), is: () => false },
          uiLog: createMockUILog(),
          uiStorage: { init: () => Promise.resolve() },
          deviceIdentity: { initialize: () => Promise.resolve() },
          deletionJournal: { initialize: () => Promise.resolve() },
          router: { events: EMPTY },
          uiAlert: {
            showAppShetItSelfMessage: () => {
              resolve('reported');
              return Promise.resolve();
            },
          },
          __finishStart: () => resolve('started'),
        },
        Object.fromEntries(
          STORAGES.map((field) => [
            field,
            {
              initializeStorage: () => {
                steps.push(field);
                return Promise.resolve();
              },
              storageReady: () =>
                field === unreadable
                  ? Promise.reject(new Error(field))
                  : Promise.resolve(),
            },
          ]),
        ),
      );
      component.__appReady();
    });
    return { ended: await ended, steps };
  }

  it('reads every collection once before the app goes on', async () => {
    const { ended, steps } = await start();

    expect(ended).toBe('started');
    // One that is not read refuses every write.
    expect(steps.sort()).toEqual([...STORAGES].sort());
  });

  it('does not go on when the shared accessories cannot be read', async () => {
    expect((await start('uiAccessoryStorage')).ended).toBe('reported');
  });
});
