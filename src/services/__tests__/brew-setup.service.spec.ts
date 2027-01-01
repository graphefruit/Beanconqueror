import { Provider, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { AlertController, ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { EMPTY } from 'rxjs';

import de from '../../assets/i18n/de.json';
import en from '../../assets/i18n/en.json';
import { Bean } from '../../classes/bean/bean';
import { BrewFlow } from '../../classes/brew/brewFlow';
import { Preparation } from '../../classes/preparation/preparation';
import { Settings } from '../../classes/settings/settings';
import { prefillIndex } from '../../stores/brews/brew-prefill-index';
import { BrewPrefillStore } from '../../stores/brews/brew-prefill.store';
import { BrewRecordings } from '../../stores/brews/brew-recordings';
import { drainMicrotasks } from '../../test-utils/fake-clock';
import { BrewSetup } from '../brew-setup.service';
import { CoffeeBluetoothDevicesService } from '../coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { QuickActionService } from '../quickAction/quick-action.service';
import { UIAnalytics } from '../uiAnalytics';
import { UIBeanHelper } from '../uiBeanHelper';
import { UIBeanStorage } from '../uiBeanStorage';
import { UIBrewHelper } from '../uiBrewHelper';
import { UIBrewStorage } from '../uiBrewStorage';
import { UIHelper } from '../uiHelper';
import { UILog } from '../uiLog';
import { UIMillHelper } from '../uiMillHelper';
import { UIMillStorage } from '../uiMillStorage';
import { UIPreparationHelper } from '../uiPreparationHelper';
import { UIPreparationStorage } from '../uiPreparationStorage';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIToast } from '../uiToast';

interface Entry {
  readonly finished: boolean;
  readonly config: { readonly uuid: string };
  readonly internal_share_code?: string;
}

const entry = (uuid: string, finished = false): Entry => ({
  finished,
  config: { uuid },
  internal_share_code: uuid,
});

/** An alert of Ionic as far as the app looks at it. */
interface ShownAlert {
  readonly header: string;
  readonly subHeader: string;
  readonly buttons: readonly {
    readonly text: string;
    readonly role?: string;
  }[];
}

/**
 * Without an open bean, method or grinder no brew begins: whoever asks for one is told what is
 * missing and gets there with one tap.
 */
describe('What a new brew still needs', () => {
  let stored: Record<'beans' | 'methods' | 'mills', Entry[]>;
  /** The questions that were asked, and how each of them is answered. */
  let asked: ShownAlert[];
  let answer: (role?: string) => void;
  let added: string[];
  let opened: jasmine.Spy;
  let toast: jasmine.Spy;
  let helper: UIBrewHelper;

  beforeEach(() => {
    stored = {
      beans: [entry('kenya')],
      methods: [entry('v60')],
      mills: [entry('niche')],
    };
    asked = [];
    added = [];
    opened = jasmine
      .createSpy('create')
      .and.returnValue(new Promise(() => undefined));
    toast = jasmine.createSpy('showNoteToast');
    const stub = (provide: Type<unknown>, useValue: object): Provider => ({
      provide,
      useValue,
    });
    const storage = (entries: () => Entry[]) => ({
      attachOnEvent: () => EMPTY,
      getAllEntries: entries,
    });
    const adds = (what: string) => () => {
      added.push(what);
      return Promise.resolve();
    };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        stub(
          UIBeanStorage,
          storage(() => stored.beans),
        ),
        stub(
          UIPreparationStorage,
          storage(() => stored.methods),
        ),
        stub(
          UIMillStorage,
          storage(() => stored.mills),
        ),
        stub(
          UIBrewStorage,
          storage(() => []),
        ),
        stub(BrewPrefillStore, { index: () => prefillIndex([]) }),
        stub(UISettingsStorage, { getSettings: () => new Settings() }),
        stub(AlertController, {
          create: (alert: ShownAlert) => {
            asked.push(alert);
            return Promise.resolve({
              present: () => Promise.resolve(),
              onDidDismiss: () =>
                new Promise((resolve) => {
                  answer = (role) => resolve({ role });
                }),
            });
          },
        }),
        stub(ModalController, { create: opened }),
        stub(UIBeanHelper, { addBean: adds('bean') }),
        stub(UIPreparationHelper, { addPreparation: adds('preparation') }),
        stub(UIMillHelper, { addMill: adds('grinder') }),
        stub(UIToast, { showNoteToast: toast }),
        stub(UIAnalytics, { trackEvent: () => undefined }),
        stub(UILog, { log: () => undefined, error: fail }),
        stub(UIHelper, {}),
        stub(CoffeeBluetoothDevicesService, {}),
      ],
    });
    helper = TestBed.inject(UIBrewHelper);
    speak('de');
  });

  function speak(language: 'de' | 'en'): void {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation(language, language === 'de' ? de : en);
    translate.use(language);
  }

  /** Taps a button of the question by what stands on it. */
  async function tap(text: string): Promise<void> {
    const button = asked.at(-1)?.buttons.find((one) => one.text === text);
    if (!button) {
      throw new Error(`No button "${text}"`);
    }
    answer(button.role);
    await drainMicrotasks();
  }

  const CASES = [
    {
      without: ['beans'],
      german: ['Fehlt noch: Bohne', 'Bohne hinzufügen'],
      english: ['Still missing: Bean', 'Add bean'],
      leads: 'bean',
    },
    {
      without: ['methods'],
      german: ['Fehlt noch: Zubereitung', 'Zubereitung hinzufügen'],
      english: ['Still missing: Preparation', 'Add preparation'],
      leads: 'preparation',
    },
    {
      without: ['mills'],
      german: ['Fehlt noch: Mühle', 'Mühle hinzufügen'],
      english: ['Still missing: Grinder', 'Add grinder'],
      leads: 'grinder',
    },
    {
      without: ['methods', 'mills'],
      german: ['Fehlt noch: Zubereitung und Mühle', 'Zubereitung hinzufügen'],
      english: ['Still missing: Preparation and Grinder', 'Add preparation'],
      leads: 'preparation',
    },
    {
      without: ['beans', 'methods', 'mills'],
      german: ['Fehlt noch: Bohne, Zubereitung und Mühle', 'Bohne hinzufügen'],
      english: ['Still missing: Bean, Preparation, and Grinder', 'Add bean'],
      leads: 'bean',
    },
  ] as const;

  for (const { without, german, english, leads } of CASES) {
    for (const [how, left] of [
      ['no', []],
      ['only archived', [entry('old', true)]],
    ] as const) {
      it(`is named with ${how} ${without.join(', ')}, and one tap leads there`, async () => {
        without.forEach((list) => (stored[list] = [...left]));

        await expectAsync(helper.addBrew()).toBeResolvedTo(false);
        await drainMicrotasks();

        expect(asked.map(({ header }) => header)).toEqual([german[0]]);
        expect(asked[0].subHeader).toBe(
          'Für eine Brühung brauchst du eine Bohne, eine Zubereitung und eine Mühle. Archivierte zählen nicht.',
        );
        expect(asked[0].buttons.map(({ text }) => text)).toEqual([
          'Abbrechen',
          german[1],
        ]);
        await tap(german[1]);
        expect(added).toEqual([leads]);

        speak('en');
        void helper.addBrew();
        await drainMicrotasks();
        expect(asked[1].header).toBe(english[0]);
        await tap(english[1]);
        expect(added).toEqual([leads, leads]);
        expect(opened).not.toHaveBeenCalled();
      });
    }
  }

  it('is asked for nothing once "Cancel" was tapped', async () => {
    stored.beans = [];
    void helper.addBrew();
    await drainMicrotasks();
    await tap('Abbrechen');

    expect(added).toEqual([]);
  });

  it('is named by every way to a new brew', async () => {
    stored.mills = [];
    const bean = stored.beans[0] as unknown as Bean;
    const method = stored.methods[0] as unknown as Preparation;
    const ways: Record<string, () => unknown> = {
      '"+"': () => helper.addBrew(),
      'a shortcut on the home screen, the widget': () =>
        TestBed.inject(QuickActionService).open('Brew'),
      'a long press on "+"': () => helper.longPressAddBrew(),
      '"Brew" at a bean': () => helper.addBrewWithPresetBean(bean),
      '"Brew" at a method': () => helper.addBrewWithPreparation(method),
      'a shared shot': () =>
        helper.addBrewFromVisualizerWithGraph(new BrewFlow()),
      'a tag of a bean': () =>
        helper.startBrewForBeanByInternalShareCode('kenya'),
      'a tag of a bean that asks for the method': () =>
        helper.startBrewAndChoosePreparationMethodForBeanByInternalShareCode(
          'kenya',
        ),
      '"Repeat"': () => helper.canBrewIfNotShowMessage(),
    };

    for (const [way, go] of Object.entries(ways)) {
      asked = [];
      void go();
      await drainMicrotasks();

      expect(asked.map(({ header }) => header))
        .withContext(way)
        .toEqual(['Fehlt noch: Mühle']);
      await tap('Abbrechen');
    }
    expect(opened).not.toHaveBeenCalled();
  });

  it('is asked for once, however often "+" is tapped', async () => {
    stored.beans = [];
    void helper.addBrew();
    void helper.addBrew();
    await drainMicrotasks();
    expect(asked.length).toBe(1);

    await tap('Abbrechen');
    void helper.addBrew();
    await drainMicrotasks();
    expect(asked.length).toBe(2);
  });

  it('does not lead away from a brew that is recorded', async () => {
    stored.beans = [];
    TestBed.inject(BrewRecordings).note({}, true);
    void helper.addBrew();
    await drainMicrotasks();

    expect(asked).toEqual([]);
    expect(toast).toHaveBeenCalledOnceWith('TOAST_BREW_RECORDING');
  });

  it('is added at once by a page that has named it already', async () => {
    await TestBed.inject(BrewSetup).add('preparation');

    expect(asked).toEqual([]);
    expect(added).toEqual(['preparation']);
  });

  it('is nothing with one of each', async () => {
    void helper.addBrew();
    await drainMicrotasks();

    expect(asked).toEqual([]);
  });
});
