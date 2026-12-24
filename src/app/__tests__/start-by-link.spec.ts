import { TestBed } from '@angular/core/testing';

import { BrewSurroundings } from '../../brew-session/__tests__/brew-surroundings';
import {
  answerAt,
  jsonResponse,
} from '../../brew-session/__tests__/fake-network';
import { STARTUP_VIEW_ENUM } from '../../enums/settings/startupView';
import { IntentHandlerService } from '../../services/intentHandler/intent-handler.service';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { UIHelper } from '../../services/uiHelper';
import { UILog } from '../../services/uiLog';
import { UIPreparationStorage } from '../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../services/uiSettingsStorage';
import { VisualizerService } from '../../services/visualizerService/visualizer-service.service';
import { jsonCopy } from '../../stores/core/read-only';
import { kitchen } from '../../test-utils/brew-form-data';
import { advance } from '../../test-utils/fake-clock';
import { AppComponent } from '../app.component';
import { BrewAddComponent } from '../brew/brew-add/brew-add.component';

/** The page below the form is there before a shot from the network is. */
const PAGE_LOADS_MS = 200;
const SHOT_LOADS_MS = 900;
const STARTED_MS = 2000;

const SHARED_SHOT = { weight: [{ actual_weight: 36 }] };
const TAG_OF_KENYA = 'https://beanconqueror.com/app/nfc/#3E95E1/START_BREW';

const after = <T>(ms: number, value: T) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

/** The app was closed, and its start view is the form of a new brew. */
describe('AppComponent starting with the form of a new brew', () => {
  let around: BrewSurroundings;
  /** What each form was opened with. */
  let forms: Readonly<Record<string, unknown>>[];

  beforeEach(async () => {
    forms = [];
    around = new BrewSurroundings({
      screen: {
        show: ({ component, componentProps = {} }) => {
          if (component === BrewAddComponent) {
            forms.push(componentProps);
          }
          return undefined;
        },
        hide: () => undefined,
      },
    });
    const { settings, beans, preparations, mills } = kitchen();
    settings.startup_view = STARTUP_VIEW_ENUM.ADD_BREW;
    beans[1].internal_share_code = '3E95E1';
    await around.setUp(
      jsonCopy({
        SETTINGS: [settings],
        BEANS: [...beans],
        PREPARATION: [...preparations],
        MILL: [...mills],
      }),
      [{ provide: VisualizerService, useClass: VisualizerService }],
    );
    answerAt('https://visualizer.coffee', () =>
      after(
        SHOT_LOADS_MS,
        jsonResponse({
          brewdata: { application: 'BEANCONQUEROR', brewFlow: SHARED_SHOT },
        }),
      ),
    );
  });

  afterEach(() => around.tearDown());

  /** Starts the app, which the system hands the `link` that opened it. */
  async function start(link?: string): Promise<void> {
    if (link) {
      TestBed.inject(IntentHandlerService).openLink(link);
      await advance();
    }
    const app = Object.assign(
      Object.create(AppComponent.prototype) as {
        __finishStart: () => Promise<void>;
      },
      {
        router: { navigate: () => after(PAGE_LOADS_MS, true) },
        uiHelper: TestBed.inject(UIHelper),
        uiBrewHelper: TestBed.inject(UIBrewHelper),
        uiSettingsStorage: TestBed.inject(UISettingsStorage),
        uiPreparationStorage: TestBed.inject(UIPreparationStorage),
        uiAnalytics: TestBed.inject(UIAnalytics),
        uiAlert: TestBed.inject(UIAlert),
        uiLog: TestBed.inject(UILog),
        intentHandlerService: TestBed.inject(IntentHandlerService),
        uiExportImportHelper: { allCollectionsRead: () => undefined },
        startLanguage: { useDeviceLanguage: () => Promise.resolve() },
        brewReferences: { logMissingReferences: () => undefined },
        deleteCommands: { finishInterrupted: () => Promise.resolve() },
        attachmentManifest: { start: () => Promise.resolve() },
        __checkUpdate: () => Promise.resolve(undefined),
        __initApp: () => Promise.resolve(),
      },
    );
    void app.__finishStart();
    await advance(STARTED_MS);
  }

  it('opens it empty', async () => {
    await start();

    expect(forms).toEqual([{}]);
  });

  it('opens the brew of the shot that a link shares instead, also when that loads longer', async () => {
    await start('https://beanconqueror.com?visualizerShare=ABCD');

    expect(forms).toEqual([{ brew_flow_preset: SHARED_SHOT }]);
    expect(around.messages).toEqual([]);
  });

  it('opens the brew with the bean of a tag instead', async () => {
    await start(TAG_OF_KENYA);

    expect(forms.map(Object.keys)).toEqual([['bean_preset']]);
    expect(forms[0].bean_preset).toEqual(
      jasmine.objectContaining({ name: 'Kenya' }),
    );
    expect(around.messages).toEqual([]);
  });
});
