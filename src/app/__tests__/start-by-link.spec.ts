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
import { MillCommands } from '../../stores/mills/mill-commands';
import { MillStore } from '../../stores/mills/mill.store';
import { kitchen } from '../../test-utils/brew-form-data';
import { BrewForm } from '../../test-utils/brew-screen-drivers';
import { advance } from '../../test-utils/fake-clock';
import { AppComponent } from '../app.component';
import { BeansDetailComponent } from '../beans/beans-detail/beans-detail.component';
import { needsSetup } from '../brew/brew-screens';
import { MillFormComponent } from '../mill/mill-form/mill-form.component';

/** The page below the form is there before a shot from the network is. */
const PAGE_LOADS_MS = 200;
const SHOT_LOADS_MS = 900;
const STARTED_MS = 2000;

const SHARED_SHOT = { weight: [{ actual_weight: 36 }] };
const DELETED_SHOT = 'GONE';
const linkToShot = (code: string) =>
  `https://beanconqueror.com?visualizerShare=${code}`;
const tagOfKenya = (action: string) =>
  `https://beanconqueror.com/app/nfc/#3E95E1/${action}`;

const after = <T>(ms: number, value: T) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

/** The app was closed, and its start view is the form of a new brew. */
describe('AppComponent starting with the form of a new brew', () => {
  let around: BrewSurroundings;
  /** What each form was opened with. */
  let forms: Readonly<Record<string, unknown>>[];
  /** What was opened besides. */
  let others: unknown[];

  beforeEach(async () => {
    forms = [];
    others = [];
    around = new BrewSurroundings({
      screen: {
        show: ({ component, componentProps = {} }) => {
          if (component === BrewForm.ofNew) {
            forms.push(componentProps);
          } else {
            others.push(component);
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
    answerAt('https://visualizer.coffee', (path) =>
      after(
        SHOT_LOADS_MS,
        jsonResponse(
          path.includes(DELETED_SHOT)
            ? { error: 'Shot not found' }
            : {
                brewdata: {
                  application: 'BEANCONQUEROR',
                  brewFlow: SHARED_SHOT,
                },
              },
        ),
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
        // What waits for the first frame of the start page is not looked at here.
        startSplash: { shown: new Promise<void>(() => undefined) },
        __checkUpdate: () => Promise.resolve(undefined),
        __initApp: () => Promise.resolve(),
      },
    );
    void app.__finishStart();
    await advance(STARTED_MS);
    await around.untilLoaded();
    await advance();
  }

  it('opens it empty', async () => {
    await start();

    expect(forms).toEqual([{}]);
  });

  it('says what a brew needs, and leads there, once every grinder is archived, unless its form does that', async () => {
    const commands = TestBed.inject(MillCommands);
    for (const { config } of TestBed.inject(MillStore).entries()) {
      await commands.archive(config.uuid);
    }

    await start();

    expect(around.messages).toEqual(needsSetup ? ['BREW_NEEDS'] : []);
    expect(forms).toEqual(needsSetup ? [] : [{}]);
    expect(others).toEqual(needsSetup ? [MillFormComponent] : []);
  });

  it('opens the brew of the shot that a link shares instead, also when that loads longer', async () => {
    await start(linkToShot('ABCD'));

    expect(forms).toEqual([{ brew_flow_preset: SHARED_SHOT }]);
    expect(around.messages).toEqual([]);
  });

  it('opens the brew with the bean of a tag instead', async () => {
    await start(tagOfKenya('START_BREW'));

    expect(forms.map(Object.keys)).toEqual([['bean_preset']]);
    expect(forms[0].bean_preset).toEqual(
      jasmine.objectContaining({ name: 'Kenya' }),
    );
    expect(around.messages).toEqual([]);
  });

  for (const [what, link, opened, messages] of [
    ['the details of a bean', tagOfKenya('DETAIL'), [BeansDetailComponent], []],
    [
      'a message that the shot cannot be loaded',
      linkToShot(DELETED_SHOT),
      [],
      ['VISUALIZER_SHOT_IMPORT_FAILED'],
    ],
    [
      'a message that it does not know the link',
      'beanconqueror://SOMETHING_NEW',
      [],
      ['QR.WRONG_QRCODE_DESCRIPTION'],
    ],
  ] as const) {
    it(`leaves it out as well where the link brings no brew, but ${what}`, async () => {
      await start(link);

      expect(forms).toEqual([]);
      expect(others).toEqual([...opened]);
      expect(around.messages).toEqual([...messages]);
    });
  }
});
