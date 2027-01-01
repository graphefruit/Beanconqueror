import { IMill } from '../../../../interfaces/mill/iMill';
import { GrinderWizardComponent } from '../grinder-wizard.component';
import {
  grinderDevice,
  GrinderScreen,
  ID,
  MOTTO,
  NAME,
  OTHER_ID,
  OTHER_NAME,
  PLAIN,
  SECOND,
} from './grinder-screen';

const MODEL: Partial<IMill> = {
  name: 'Kitchen',
  model: 'bookoo-motto-80',
  grind_scale: { kind: 'micron', step: 1, min: 0, max: 1000 },
  has_adjustable_speed: true,
  speed_range: { min: 500, max: 1500, step: 50 },
  has_adjustable_feed: true,
};
const OFFICE: Partial<IMill> = {
  name: 'Office',
  note: 'mine',
  attachments: ['a.jpg'],
  has_timer: true,
};
const SEARCH_MS = 61_000;

describe('GrinderWizardComponent', () => {
  let screen: GrinderScreen;

  beforeEach(() => {
    screen = new GrinderScreen();
    screen.radio.around.set(ID, NAME);
  });
  afterEach(() => screen.end());

  const open = async (
    uuid: string | undefined,
    inputs: Record<string, unknown> = {},
    options: Parameters<GrinderScreen['start']>[1] = { inModal: true },
    mills: Parameters<GrinderScreen['start']>[0] = {
      [MOTTO]: MODEL,
      [PLAIN]: OFFICE,
      [SECOND]: { name: 'Second', connectedMillDevice: undefined },
    },
  ) => {
    await screen.start(mills, options);
    return screen.show(GrinderWizardComponent, { uuid, ...inputs });
  };
  const focused = () => document.activeElement;
  const counter = () =>
    screen.element.querySelector('.counter').textContent.trim();
  const connected = async (uuid = MOTTO) => {
    await open(uuid);
    if (uuid === PLAIN) {
      await screen.press('Bookoo Motto 80');
    }
    await screen.press(NAME);
  };
  const isConnected = () => screen.radio.isConnected(ID);

  describe('its steps', () => {
    it('are two for a grinder of that model, and the search begins by itself', async () => {
      await open(MOTTO);
      expect(counter()).toBe('PREPARATION_MACHINE_WIZARD_STEP');
      expect(screen.button('PREPARATION_MACHINE_WIZARD_CLOSE')).toBeDefined();
      expect(screen.shows('GRINDER.WHICH_TYPE')).toBeFalse();
      expect(screen.radio.isScanning).toBeTrue();
      await screen.press(NAME);
      expect(screen.shows('MACHINE_CONNECT.TELLS_NOW')).toBeTrue();
    });

    it('are three without a model, where the kind is asked for first', async () => {
      await open(PLAIN);
      expect(screen.shows('GRINDER.WHICH_TYPE')).toBeTrue();
      expect(screen.shows('GRINDER.ONLY_THESE')).toBeTrue();
      expect(screen.radio.isScanning).toBeFalse();
      await screen.press('Bookoo Motto 80');
      expect(screen.radio.isScanning).toBeTrue();
      await screen.press('BACK');
      expect(screen.radio.isScanning).toBeFalse();
      expect(screen.shows('GRINDER.WHICH_TYPE')).toBeTrue();
    });

    it('put the focus on the title of each', async () => {
      await open(PLAIN);
      document.body.append(screen.element);
      await screen.press('Bookoo Motto 80');
      await screen.until(() => focused()?.id !== '');
      expect(focused().id).toBe('grinder-wizard-title');
    });
  });

  describe('the search', () => {
    it('connects nothing by itself, also where it finds just one', async () => {
      await open(MOTTO);
      await screen.go(SEARCH_MS);
      expect(screen.radio.connected).toEqual([]);
      expect(screen.button(NAME)).toBeDefined();
      expect(screen.shows('GRINDER.SEVERAL_HINT')).toBeFalse();
      expect(screen.button('PREPARATION_MACHINE_SEARCH_AGAIN')).toBeDefined();
      expect(screen.announced).toEqual(['GRINDER.FOUND_ONE']);
    });

    it('helps to tell two apart', async () => {
      screen.radio.around.set(OTHER_ID, OTHER_NAME);
      await open(MOTTO);
      expect(screen.button(OTHER_NAME)).toBeDefined();
      expect(screen.shows('GRINDER.SEVERAL_HINT')).toBeTrue();
    });

    it('says what to look at where it has found nothing', async () => {
      screen.radio.around.clear();
      await open(MOTTO);
      expect(screen.shows('GRINDER.SEARCH_HINT')).toBeTrue();
      await screen.go(SEARCH_MS);
      expect(screen.shows('GRINDER.NOTHING_TITLE')).toBeTrue();
      expect(screen.shows('GRINDER.NOTHING_ON')).toBeTrue();

      screen.radio.around.set(ID, NAME);
      await screen.press('PREPARATION_MACHINE_SEARCH_AGAIN');
      expect(screen.button(NAME)).toBeDefined();
    });

    it('says where Bluetooth is off or not allowed on an iPhone, and searches again', async () => {
      screen.radio.isOn = false;
      await open(MOTTO);
      await screen.go(5000);
      expect(
        screen.shows('SCALE_SEARCH.BLUETOOTH_OFF_OR_NOT_ALLOWED'),
      ).toBeTrue();
      screen.radio.isOn = true;
      await screen.press('BLUETOOTH_DEVICE_CHOOSER.SEARCH_AGAIN');
      expect(screen.button(NAME)).toBeDefined();
    });

    it('waits for what the app connects after its start, which is no part of its time', async () => {
      await screen.start({ [MOTTO]: MODEL });
      screen.appConnects(true);
      await screen.show(GrinderWizardComponent, { uuid: MOTTO });
      await screen.go(SEARCH_MS);
      expect(screen.radio.scannedAt).toEqual([]);
      expect(screen.shows('GRINDER.SEARCH_HINT')).toBeTrue();
      screen.appConnects(false);
      await screen.go();
      expect(screen.button(NAME)).toBeDefined();
    });

    it('starts nothing once the wizard is closed', async () => {
      screen.radio.around.clear();
      await open(MOTTO);
      screen.close();
      await screen.go(10_000);
      expect(screen.radio.isScanning).toBeFalse();
      screen.radio.see({ id: ID, name: NAME });
      await screen.go();
      expect(screen.radio.connected).toEqual([]);
      expect(screen.writes).toBe(0);
    });
  });

  describe('the one that was pressed', () => {
    it('shows what it reports, with the grind size set by hand', async () => {
      await connected();
      expect(screen.shows('PREPARATION_MACHINE_CONNECTED')).toBeTrue();
      expect(screen.values).toEqual(['262 µm', '800 MILL_SPEED_UNIT', '40']);
      expect(screen.shows('GRINDER.HOW_IT_WORKS')).toBeTrue();
      expect(screen.announced.at(-1)).toBe('PREPARATION_MACHINE_CONNECTED');
      expect(screen.writes).toBe(0);
    });

    it('goes back to what was found on Cancel, and is left', async () => {
      screen.radio.holdsConnect = true;
      await open(MOTTO);
      document.body.append(screen.element);
      // The title takes the focus once it is shown, and would take it later from the row.
      await screen.until(() => focused()?.id === 'grinder-wizard-title');
      await screen.press(NAME);
      expect(screen.shows('GRINDER.CONNECTING_TO')).toBeTrue();
      await screen.press('CANCEL');
      await screen.until(() => focused()?.hasAttribute('data-device'));
      expect(focused().getAttribute('data-device')).toBe(ID);
      screen.radio.answer();
      await screen.go();
      expect(isConnected()).toBeFalse();
      expect(screen.shows('MACHINE_CONNECT.TELLS_NOW')).toBeFalse();
    });

    it('is not connected where it reports nothing, and another search helps', async () => {
      screen.radio.isMute = true;
      await open(MOTTO);
      await screen.press(NAME);
      await screen.go(10_000);
      expect(screen.shows('GRINDER.SILENT_TITLE')).toBeTrue();
      expect(isConnected()).toBeFalse();
      expect(screen.button('BLUETOOTH_DEVICE_CHOOSER.TRY_AGAIN')).toBe(
        undefined,
      );

      screen.radio.isMute = false;
      await screen.press('PREPARATION_MACHINE_SEARCH_AGAIN');
      await screen.press(NAME);
      expect(screen.shows('MACHINE_CONNECT.TELLS_NOW')).toBeTrue();
    });

    for (const { what, stop, title, text, key } of [
      {
        what: 'Bluetooth is off by then',
        stop: () => {
          screen.radio.isOn = false;
        },
        title: 'SCALE_SEARCH.BLUETOOTH_OFF',
        text: 'BLUETOOTH_DEVICE_CHOOSER_HINT.TURN_ON',
        key: 'BLUETOOTH_DEVICE_CHOOSER.SEARCH_AGAIN',
      },
      {
        what: 'the access is gone by then',
        stop: () => screen.forbidBluetooth(),
        title: 'PREPARATION_MACHINE_ERROR_PERMISSION_TITLE',
        text: 'PREPARATION_MACHINE_ERROR_PERMISSION_TEXT',
        key: 'SCAN_OPEN_SETTINGS',
      },
    ]) {
      it(`says so where ${what}, and not that the grinder is silent`, async () => {
        await open(MOTTO, {}, { inModal: true, phone: 'android' });
        stop();
        await screen.press(NAME);
        expect(screen.shows(title)).toBeTrue();
        expect(screen.shows(text)).toBeTrue();
        expect(screen.button(key)).toBeDefined();
        expect(screen.shows('GRINDER.SILENT_TEXT')).toBeFalse();
        expect(screen.button(NAME)).toBeUndefined();
      });
    }

    it('is found again once Bluetooth is on', async () => {
      await open(MOTTO);
      screen.radio.isOn = false;
      await screen.press(NAME);
      screen.radio.isOn = true;
      await screen.press('BLUETOOTH_DEVICE_CHOOSER.SEARCH_AGAIN');
      await screen.press(NAME);
      expect(screen.shows('MACHINE_CONNECT.TELLS_NOW')).toBeTrue();
    });

    it('leads to the settings where the access is gone', async () => {
      await open(MOTTO, {}, { inModal: true, phone: 'android' });
      screen.forbidBluetooth();
      await screen.press(NAME);
      await screen.press('SCAN_OPEN_SETTINGS');
      expect(screen.openSettings).toHaveBeenCalled();
    });

    it('can be connected again where Bluetooth went off in the last step', async () => {
      await connected();
      screen.radio.isOn = false;
      screen.radio.lose(ID);
      await screen.go(120_000);
      expect(screen.shows('MACHINE_CONNECT.LOST_TITLE')).toBeTrue();
      expect(screen.shows('GRINDER.CONNECTING_TO')).toBeFalse();

      // Asked for now, so the user is told why not.
      await screen.press('BLUETOOTH_DEVICE_CHOOSER.TRY_AGAIN');
      await screen.go(5000);
      expect(
        screen.shows('SCALE_SEARCH.BLUETOOTH_OFF_OR_NOT_ALLOWED'),
      ).toBeTrue();

      screen.radio.isOn = true;
      await screen.press('BLUETOOTH_DEVICE_CHOOSER.TRY_AGAIN');
      expect(screen.values[0]).toBe('262 µm');
    });

    it('asks to try again where Bluetooth is off in the last step, as its key is named', async () => {
      await open(MOTTO, {}, { inModal: true, phone: 'android' });
      await screen.press(NAME);
      screen.radio.isOn = false;
      screen.radio.lose(ID);
      await screen.go(120_000);
      await screen.press('BLUETOOTH_DEVICE_CHOOSER.TRY_AGAIN');
      await screen.go(5000);

      expect(screen.shows('SCALE_SEARCH.BLUETOOTH_OFF')).toBeTrue();
      expect(screen.shows('GRINDER.LOST_BLUETOOTH_OFF')).toBeTrue();
      expect(screen.shows('BLUETOOTH_DEVICE_CHOOSER_HINT.TURN_ON')).toBeFalse();
      expect(screen.button('BLUETOOTH_DEVICE_CHOOSER.TRY_AGAIN')).toBeDefined();
    });

    it('goes on connecting after a while in the background, with the focus on Cancel', async () => {
      screen.radio.holdsConnect = true;
      await open(MOTTO);
      document.body.append(screen.element);
      await screen.until(() => focused()?.id === 'grinder-wizard-title');
      await screen.press(NAME);
      await screen.until(() => focused()?.classList.contains('cancel'));
      screen.background();
      await screen.go();
      expect(screen.shows('GRINDER.SILENT_TITLE')).toBeFalse();
      screen.foreground();
      await screen.go();
      expect(screen.shows('GRINDER.CONNECTING_TO')).toBeTrue();
      expect(focused().classList).toContain('cancel');
    });

    it('leaves the focus on the title as it is connected again in the last step', async () => {
      await connected();
      document.body.append(screen.element);
      screen.radio.around.clear();
      screen.radio.lose(ID);
      await screen.go(60_000);
      screen.button('BLUETOOTH_DEVICE_CHOOSER.TRY_AGAIN').focus();
      await screen.press('BLUETOOTH_DEVICE_CHOOSER.TRY_AGAIN');
      await screen.until(() => focused() !== document.body);
      expect(focused().id).toBe('grinder-wizard-title');
    });

    it('can be connected again where it was lost in the last step', async () => {
      await connected();
      screen.radio.around.clear();
      screen.radio.lose(ID);
      await screen.go(60_000);
      expect(screen.shows('MACHINE_CONNECT.LOST_TITLE')).toBeTrue();
      expect(screen.values).toEqual(['–', '–', '–']);
      await screen.press('BLUETOOTH_DEVICE_CHOOSER.TRY_AGAIN');
      expect(screen.values[0]).toBe('262 µm');
    });
  });

  describe('before the last key', () => {
    for (const { way, leave } of [
      { way: 'Back', leave: () => screen.press('BACK') },
      {
        way: 'the end of the wizard',
        leave: () => Promise.resolve(screen.close()),
      },
    ]) {
      it(`leaves the grinder after ${way}, with nothing stored`, async () => {
        await connected();
        await leave();
        await screen.go();
        expect(isConnected()).toBeFalse();
        expect(screen.writes).toBe(0);
        expect(screen.infos).toEqual([]);
      });
    }

    it('keeps the one that this grinder had connected before', async () => {
      await open(
        MOTTO,
        {},
        { inModal: true },
        {
          [MOTTO]: { ...MODEL, connectedMillDevice: grinderDevice() },
        },
      );
      await screen.press(NAME);
      screen.close();
      await screen.go();
      // Connected by the wizard alone, it is left.
      expect(isConnected()).toBeFalse();

      await screen.show(GrinderWizardComponent, { uuid: MOTTO });
      await screen.press(NAME);
      await screen.press('PREPARATION_MACHINE_DONE');
      screen.close();
      await screen.show(GrinderWizardComponent, { uuid: MOTTO });
      // It tells nobody of itself while it is connected.
      await screen.press(NAME);
      await screen.press('BACK');
      screen.close();
      await screen.go();
      expect(isConnected()).toBeTrue();
    });

    it('leaves it while its page is out of sight, and connects it again there', async () => {
      await open(MOTTO).then(async (wizard) => {
        await screen.press(NAME);
        wizard.ionViewDidLeave();
        await screen.go();
        expect(isConnected()).toBeFalse();
        wizard.ionViewWillEnter();
        await screen.go();
        expect(isConnected()).toBeTrue();
        expect(screen.values[0]).toBe('262 µm');
      });
    });
  });

  describe('Done', () => {
    it('stores the device with one save and stays connected', async () => {
      await connected();
      const before = screen.stored(MOTTO);
      await screen.press('PREPARATION_MACHINE_DONE');
      expect(screen.writes).toBe(1);
      expect({ ...screen.stored(MOTTO), config: 0 as never }).toEqual({
        ...before,
        connectedMillDevice: grinderDevice(),
        config: 0 as never,
      });
      expect(screen.dismiss).toHaveBeenCalledWith(undefined, 'done');
      expect(screen.infos).toEqual(['GRINDER.DONE']);
      screen.close();
      await screen.go(5000);
      expect(isConnected()).toBeTrue();
    });

    it('stores that it does not stay connected in the background', async () => {
      await connected();
      screen.element
        .querySelector('ion-toggle')
        .dispatchEvent(
          new CustomEvent('ionChange', { detail: { checked: false } }),
        );
      await screen.press('PREPARATION_MACHINE_DONE');
      expect(screen.stored(MOTTO).connectedMillDevice.stayConnected).toBe(
        false,
      );
    });

    it('stays in the last step where that fails', async () => {
      await connected();
      screen.db.failingWrites.add('MILL');
      await screen.press('PREPARATION_MACHINE_DONE');
      const isSaving = () =>
        screen.button('PREPARATION_MACHINE_DONE').ariaBusy === 'true';
      await screen.until(() => !isSaving());
      expect(screen.dismiss).not.toHaveBeenCalled();
      expect(screen.shows('MACHINE_CONNECT.TELLS_NOW')).toBeTrue();
      expect(isConnected()).toBeTrue();

      screen.db.failingWrites.clear();
      await screen.press('PREPARATION_MACHINE_DONE');
      expect(screen.dismiss).toHaveBeenCalledWith(undefined, 'done');
    });
  });

  describe('a device of another grinder', () => {
    const owned = {
      [MOTTO]: MODEL,
      [SECOND]: {
        name: 'Second',
        connectedMillDevice: grinderDevice({
          label: 'Mine',
          stayConnected: false,
        }),
      },
    };
    const openOwned = () => open(MOTTO, {}, { inModal: true }, owned);

    it('says whose it is, and is not taken on Cancel', async () => {
      await openOwned();
      expect(screen.shows('belongs to Second')).toBeTrue();
      await screen.press(NAME);
      expect(screen.openSheet).toHaveBeenCalledTimes(1);
      expect(screen.radio.connected).toEqual([]);
      expect(screen.writes).toBe(0);
    });

    it('stays with that one until Done', async () => {
      await openOwned();
      screen.answer = { role: 'answered', data: 'take' };
      await screen.press(NAME);
      expect(screen.shows('MACHINE_CONNECT.TELLS_NOW')).toBeTrue();
      await screen.press('BACK');
      expect(screen.writes).toBe(0);
      expect(screen.stored(SECOND).connectedMillDevice).toBeDefined();
    });

    it('moves with Done in one save, with its name and its choice', async () => {
      await openOwned();
      screen.answer = { role: 'answered', data: 'take' };
      await screen.press(NAME);
      await screen.press('PREPARATION_MACHINE_DONE');
      expect(screen.writes).toBe(1);
      expect(screen.stored(MOTTO).connectedMillDevice).toEqual(
        grinderDevice({ label: 'Mine', stayConnected: false }),
      );
      expect(screen.stored(SECOND).connectedMillDevice).toBeUndefined();
    });
  });

  describe('the question for the model', () => {
    it('names what changes and what stays', async () => {
      await open(PLAIN, {}, { inModal: true, brewsOfPlain: 2 });
      await screen.press('Bookoo Motto 80');
      await screen.press(NAME);
      const changes = [...screen.element.querySelectorAll('dl > div')].map(
        (row) =>
          [row.querySelector('dt'), row.querySelector('dd [aria-hidden]')].map(
            (part) => part.textContent.replace(/\s+/g, ' ').trim(),
          ),
      );
      expect(changes).toEqual([
        ['MILL_MODEL', 'GRINDER.MODEL_NONE Bookoo Motto 80'],
        ['MILL_SCALE', 'MILL_SCALE_SUMMARY_TEXT µm, 0 to 1,000'],
        ['MILL_SPEED', 'MILL_DETAIL_OFF 500–1,500 rpm'],
        ['BREW_FIELD.MILL_FEED', 'MILL_DETAIL_OFF MILL_DETAIL_ON'],
      ]);
      expect(
        screen.element.querySelector('.keeps').textContent.trim().split(/\s+/),
      ).toEqual([
        'GRINDER.MODEL_KEEPS',
        'GRINDER.MODEL_KEEPS_TEXT',
        'GRINDER.MODEL_WITHOUT',
      ]);
    });

    it('takes scale, speed and bean feed in the same save, and nothing else', async () => {
      await connected(PLAIN);
      const before = screen.stored(PLAIN);
      await screen.press('GRINDER.MODEL_TAKE');
      expect(screen.writes).toBe(1);
      expect(screen.stored(PLAIN)).toEqual(
        jasmine.objectContaining({
          name: before.name,
          note: before.note,
          attachments: before.attachments,
          has_timer: before.has_timer,
          model: MODEL.model,
          grind_scale: MODEL.grind_scale,
          has_adjustable_speed: true,
          speed_range: MODEL.speed_range,
          has_adjustable_feed: true,
          connectedMillDevice: grinderDevice(),
        }),
      );
      expect(screen.toast.showActionToast.calls.allArgs()).toEqual([
        ['GRINDER.DONE_MODEL', 'GRINDER.MODEL_UNDO'],
      ]);
    });

    it('gives the fields back on "Undo model" and keeps the device', async () => {
      await connected(PLAIN);
      const before = screen.stored(PLAIN);
      screen.toast.showActionToast.and.resolveTo(true);
      await screen.press('GRINDER.MODEL_TAKE');
      await screen.go();
      expect({ ...screen.stored(PLAIN), config: 0 as never }).toEqual({
        ...before,
        connectedMillDevice: grinderDevice(),
        config: 0 as never,
      });
      expect(screen.infos).toEqual(['GRINDER.MODEL_UNDONE']);
    });

    it('stores only the device without the model', async () => {
      await connected(PLAIN);
      const before = screen.stored(PLAIN);
      await screen.press('GRINDER.MODEL_SKIP');
      expect({ ...screen.stored(PLAIN), config: 0 as never }).toEqual({
        ...before,
        connectedMillDevice: grinderDevice(),
        config: 0 as never,
      });
    });

    describe('with brews in a scale of their own', () => {
      beforeEach(async () => {
        await open(
          PLAIN,
          {},
          { inModal: true, brewsOfPlain: 3 },
          {
            [PLAIN]: {
              ...OFFICE,
              grind_scale: { kind: 'clicks', step: 1, min: 0, max: 40 },
            },
          },
        );
        await screen.press('Bookoo Motto 80');
        await screen.press(NAME);
      });

      it('asks whether it was rebuilt, and stores nothing on Cancel', async () => {
        await screen.press('GRINDER.MODEL_TAKE');
        expect(screen.openSheet).toHaveBeenCalledTimes(1);
        expect(screen.writes).toBe(0);
        expect(screen.dismiss).not.toHaveBeenCalled();
        expect(screen.shows('GRINDER.MODEL_QUESTION')).toBeTrue();
      });

      it('stores the new burrs with the model', async () => {
        screen.answer = {
          role: 'answer',
          data: { rebuilt: true, baseName: 'Original', name: 'Flat' },
        };
        await screen.press('GRINDER.MODEL_TAKE');
        expect(screen.writes).toBe(1);
        expect(screen.stored(PLAIN).burrs.map(({ name }) => name)).toEqual([
          'Original',
          'Flat',
        ]);
        expect(screen.stored(PLAIN).model).toBe(MODEL.model);
      });
    });
  });

  describe('for a grinder that was just added', () => {
    for (const { way, leave } of [
      {
        way: '×',
        leave: () => screen.press('PREPARATION_MACHINE_WIZARD_CLOSE'),
      },
      { way: '"Connect later"', leave: () => screen.press('GRINDER.LATER') },
      { way: 'Back of the phone', leave: () => Promise.resolve() },
    ]) {
      it(`says after ${way} that it can be connected later`, async () => {
        await open(MOTTO, { isNew: true });
        await leave();
        screen.close();
        expect(screen.infos).toEqual(['GRINDER.LATER_DONE']);
        expect(screen.writes).toBe(0);
      });
    }

    it('does not say so once it is connected', async () => {
      await open(MOTTO, { isNew: true });
      await screen.press(NAME);
      await screen.press('PREPARATION_MACHINE_DONE');
      screen.close();
      expect(screen.infos).toEqual(['GRINDER.DONE']);
    });
  });

  describe('where it stands', () => {
    it('leads back to the grinder as a page', async () => {
      await open(undefined, {}, { route: { uuid: MOTTO } });
      await screen.press('PREPARATION_MACHINE_WIZARD_CLOSE');
      expect(screen.navigateBack).toHaveBeenCalledWith([
        '/home/profile/mills',
        MOTTO,
      ]);
    });

    it('only says that it is closed beside the list', async () => {
      const wizard = await open(MOTTO, { inPane: true }, {});
      const closed: boolean[] = [];
      wizard.closed.subscribe((isConnected) => closed.push(isConnected));
      await screen.press(NAME);
      await screen.press('PREPARATION_MACHINE_DONE');
      expect(closed).toEqual([true]);
      expect(screen.navigateBack).not.toHaveBeenCalled();
    });
  });
});
