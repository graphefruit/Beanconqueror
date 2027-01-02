import { TestBed } from '@angular/core/testing';

import { TranslateService } from '@ngx-translate/core';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { IMill } from '../../../../interfaces/mill/iMill';
import { MillFormComponent } from '../../mill-form/mill-form.component';
import { GrinderPage } from '../grinder.page';
import {
  grinderDevice,
  GrinderScreen,
  ID,
  MOTTO,
  NAME,
  SECOND,
} from './grinder-screen';

const MODEL: Partial<IMill> = {
  name: 'Kitchen',
  model: 'bookoo-motto-80',
  grind_scale: { kind: 'micron', step: 1, min: 0, max: 1000 },
  has_adjustable_speed: true,
  has_adjustable_feed: true,
  connectedMillDevice: grinderDevice(),
};

describe('GrinderPage', () => {
  let screen: GrinderScreen;

  beforeEach(() => {
    screen = new GrinderScreen();
    screen.radio.around.set(ID, NAME);
  });
  afterEach(() => screen.end());

  const open = async (
    changed: Partial<IMill> = {},
    options: Parameters<GrinderScreen['start']>[1] = {},
    inputs: Record<string, unknown> = { uuid: MOTTO },
  ) => {
    await screen.start(
      { [MOTTO]: { ...MODEL, ...changed }, [SECOND]: { name: 'Second' } },
      options,
    );
    return screen.show(GrinderPage, inputs);
  };
  const standing = () =>
    screen.element.querySelector('.standing').textContent.trim();
  const key = () => screen.element.querySelector<HTMLElement>('.keys > button');
  const isMain = () => key().classList.contains('bq-outline-pill-main');
  const connected = async (changed: Partial<IMill> = {}) => {
    await open(changed);
    await screen.press('CONNECT');
    await screen.go(500);
  };

  describe('the connection', () => {
    it('is not made by opening the page', async () => {
      await open();
      await screen.go(10_000);
      expect(screen.radio.scannedAt).toEqual([]);
      expect(standing()).toBe('GRINDER.AWAY');
      expect(screen.values).toEqual(['–', '–', '–']);
      expect([key().textContent.trim(), isMain()]).toEqual(['CONNECT', true]);
      expect(screen.announced).toEqual([]);
    });

    it('is made and ended by one button, which keeps the focus', async () => {
      await open();
      document.body.append(screen.element);
      const button = key();
      button.focus();
      await screen.press('CONNECT');
      await screen.go(500);
      expect(standing()).toBe('GRINDER.CONNECTED');
      expect(screen.values).toEqual(['262 µm', '800 MILL_SPEED_UNIT', '40']);
      expect([key().textContent.trim(), isMain()]).toEqual([
        'DISCONNECT',
        false,
      ]);

      await screen.press('DISCONNECT');
      expect(standing()).toBe('GRINDER.AWAY');
      expect(screen.radio.isConnected(ID)).toBeFalse();
      expect(screen.stored(MOTTO).connectedMillDevice).toEqual(grinderDevice());
      expect(key()).toBe(button);
      expect(document.activeElement).toBe(button);
      expect(screen.announced).toEqual([
        'GRINDER.CONNECTION_PAGE_NOW_CONNECTED_SCREEN_READER',
        'GRINDER.CONNECTION_PAGE_NOW_DISCONNECTED_SCREEN_READER',
      ]);
    });

    it('takes no second tap while it searches, and says when it has found nothing', async () => {
      screen.radio.around.clear();
      await open();
      await screen.press('CONNECT');
      expect(standing()).toBe('GRINDER.SEARCHING');
      expect(key().getAttribute('aria-disabled')).toBe('true');
      await screen.press('CONNECT');
      expect(screen.radio.scannedAt.length).toBe(1);

      await screen.go(10_000);
      expect(standing()).toBe('PREPARATION_MACHINE_STATE_OFFLINE');
      expect(
        screen.shows('BLUETOOTH_DEVICE_CHOOSER.NOTHING_FOUND_NEARBY'),
      ).toBeTrue();
      expect(screen.announced).toEqual([
        'GRINDER.CONNECTION_PAGE_NOW_SEARCHING_SCREEN_READER',
        'GRINDER.CONNECTION_PAGE_NOW_UNREACHABLE_SCREEN_READER',
      ]);
      screen.radio.around.set(ID, NAME);
      await screen.press('PREPARATION_MACHINE_SEARCH_AGAIN');
      expect(standing()).toBe('GRINDER.CONNECTED');
    });

    it('says what the phone does not allow, with the settings beside it on an iPhone', async () => {
      screen.radio.isOn = false;
      await open();
      await screen.press('CONNECT');
      await screen.go(10_000);
      expect(standing()).toBe('SCALE_SEARCH.BLUETOOTH_OFF_OR_NOT_ALLOWED');
      await screen.press('SCAN_OPEN_SETTINGS');
      expect(screen.openSettings).toHaveBeenCalled();
      screen.radio.isOn = true;
      await screen.press('BLUETOOTH_DEVICE_CHOOSER.SEARCH_AGAIN');
      expect(standing()).toBe('GRINDER.CONNECTED');
    });
  });

  it('keeps in the bar what rolls away: the name, and that it is connected', async () => {
    await open();
    const running = () =>
      [...screen.element.querySelectorAll('.running > .name, .in-bar > *')].map(
        (part) => part.textContent.trim(),
      );
    expect(running()).toEqual(['Kitchen']);
    await screen.press('CONNECT');
    expect(running()).toEqual(['Kitchen', 'GRINDER.CONNECTED']);
  });

  for (const size of [100, 200]) {
    it(`cuts a long name in the bar and never the word behind it, at ${size} %`, async () => {
      await connected({ name: 'The Bookoo Motto 80 in the kitchen' });
      TestBed.inject(TranslateService).setTranslation(
        'en',
        { GRINDER: { CONNECTED: 'connected' } },
        true,
      );
      document.body.append(screen.element);
      const titles = screen.element.querySelector<HTMLElement>('.titles');
      titles.style.cssText = 'width: 208px; line-height: 1.2';
      document.documentElement.style.fontSize = `${size}%`;
      refreshTextScale(document);
      await screen.go();
      const bar = titles.getBoundingClientRect();
      const [name, word] = ['.who', '.state'].map((part) =>
        titles.querySelector<HTMLElement>(part),
      );
      const ends = word.getBoundingClientRect();
      const isCut = name.scrollWidth > name.clientWidth;
      const wordIsWhole = word.scrollWidth <= Math.ceil(ends.width);
      document.documentElement.style.fontSize = '';
      refreshTextScale(document);
      screen.element.remove();

      expect([isCut, wordIsWhole]).toEqual([true, true]);
      expect(ends.left).toBeGreaterThanOrEqual(bar.left);
      expect(ends.right).toBeLessThanOrEqual(bar.right + 0.5);
      expect(ends.bottom).toBeLessThanOrEqual(bar.bottom + 0.5);
    });
  }

  describe('the line below a value', () => {
    const OFF = 'GRINDER.OFF_AT_MILL';
    const THERE = 'GRINDER.GOES_THERE';
    const HAND = 'GRINDER.GRIND_BY_HAND';

    for (const { name, mill, hints } of [
      { name: 'of all three', mill: {}, hints: [HAND, THERE, THERE] },
      {
        name: 'in another scale',
        mill: { grind_scale: { kind: 'text' as const } },
        hints: ['GRINDER.SCALE_NOT_MICRON', THERE, THERE],
      },
      {
        name: 'without a speed',
        mill: { has_adjustable_speed: false },
        hints: [HAND, OFF, THERE],
      },
      {
        name: 'without a bean feed',
        mill: { has_adjustable_feed: undefined },
        hints: [HAND, THERE, OFF],
      },
    ]) {
      it(`says what becomes of it, ${name}`, async () => {
        await open(mill);
        expect(screen.hints).toEqual(hints);
      });
    }

    it('says that the template has the field off', async () => {
      await open();
      screen.parameters.set({ grind_size: false });
      await screen.go();
      expect(screen.hints).toEqual(
        Array.from({ length: 3 }, () => 'GRINDER.OFF_IN_TEMPLATE'),
      );
    });

    it('leads to the field of the form, and nowhere where there is nothing to do', async () => {
      const opened = spyOn(MillFormComponent, 'open').and.resolveTo(undefined);
      await open({
        grind_scale: { kind: 'text' },
        has_adjustable_speed: false,
        has_adjustable_feed: false,
      });
      const rows = screen.element.querySelectorAll<HTMLElement>('.leads');
      rows.forEach((row) => row.click());
      await screen.go();
      expect(
        opened.calls.allArgs().map(([, { mill, focus }]) => [mill.name, focus]),
      ).toEqual([
        ['Kitchen', 'scale'],
        ['Kitchen', 'speed'],
        ['Kitchen', 'feed'],
      ]);
      expect(rows[1].textContent.replace(/\s+/g, ' ').trim()).toBe(
        'MILL_SPEED GRINDER.REPORTED_NOTHING_SCREEN_READER– GRINDER.OFF_AT_MILL',
      );

      screen.close();
    });

    it('has no way where every value takes part', async () => {
      await open();
      expect(screen.element.querySelector('.leads')).toBeNull();
    });

    it('asks the list beside it for the form', async () => {
      await open(
        { has_adjustable_feed: false },
        {},
        {
          uuid: MOTTO,
          inPane: true,
        },
      );
      const asked: string[] = [];
      screen.page<GrinderPage>().edit.subscribe((field) => asked.push(field));
      screen.element.querySelector<HTMLElement>('.leads').click();
      expect(asked).toEqual(['feed']);
    });

    it('leads to the template, but not out of a dialog', async () => {
      screen.parameters.set({ grind_size: true, mill_feed: true });
      await open();
      screen.element.querySelector<HTMLElement>('.leads').click();
      await screen.go();
      expect(screen.navigateForward).toHaveBeenCalledOnceWith(
        '/home/profile/fields/template',
      );
    });

    it('does not lead out of a dialog to the template', async () => {
      screen.parameters.set({ grind_size: true, mill_feed: true });
      await open({}, { inModal: true });
      expect(screen.hints[1]).toBe('GRINDER.OFF_IN_TEMPLATE');
      expect(screen.element.querySelector('.leads')).toBeNull();
    });

    it('is heard with a unit in words, and with nothing where nothing is told', async () => {
      await open();
      const heard = () =>
        [...screen.element.querySelectorAll('.value > .visually-hidden')].map(
          (one) => one.textContent,
        );
      expect(heard()[0]).toBe('GRINDER.REPORTED_NOTHING_SCREEN_READER');
      await screen.press('CONNECT');
      expect(heard()).toEqual([
        'GRINDER.REPORTED_GRIND_SIZE_SCREEN_READER',
        'GRINDER.REPORTED_SPEED_SCREEN_READER',
        '40',
      ]);
    });
  });

  describe('on a preset', () => {
    it('asks for N while it is connected, and only then', async () => {
      screen.radio.preset = 1;
      await connected();
      expect(screen.element.querySelector('.waits').textContent.trim()).toBe(
        'GRINDER_SYNC.WAITS_FOR_N_BOTH',
      );
      expect(screen.shows('GRINDER.ONLY_ON_N_BOTH')).toBeFalse();
      await screen.press('DISCONNECT');
      expect(screen.shows('GRINDER.ONLY_ON_N_BOTH')).toBeTrue();
      expect(screen.element.querySelector('.waits')).toBeNull();
    });

    it('says nothing of N where neither speed nor bean feed goes there', async () => {
      screen.radio.preset = 1;
      await connected({
        has_adjustable_speed: false,
        has_adjustable_feed: false,
      });
      expect(standing()).toBe('GRINDER.CONNECTED');
      expect(screen.element.querySelector('.waits, .how')).toBeNull();
    });
  });

  describe('the device', () => {
    it('gets a name of its own, which shows with the one it tells', async () => {
      await open();
      screen.answer = { role: 'named', data: 'Desk' };
      await screen.press('KNOWN_DEVICES.RENAME_ACTION');
      expect(screen.stored(MOTTO).connectedMillDevice.label).toBe('Desk');
      expect(screen.shows(`from the grinder: ${NAME}`)).toBeTrue();
      expect(screen.infos).toEqual(['KNOWN_DEVICES.RENAMED']);

      screen.answer = { role: 'named', data: '' };
      await screen.press('KNOWN_DEVICES.RENAME_ACTION');
      expect(screen.stored(MOTTO).connectedMillDevice.label).toBe('');
      expect(screen.shows('from the grinder')).toBeFalse();
      expect(screen.element.querySelector('.rename').textContent).toContain(
        NAME,
      );
    });

    it('keeps its name where the sheet is closed', async () => {
      await open();
      await screen.press('KNOWN_DEVICES.RENAME_ACTION');
      expect(screen.writes).toBe(0);
    });

    it('stays connected in the background or not, stored at once', async () => {
      await open();
      screen.element
        .querySelector('ion-toggle')
        .dispatchEvent(
          new CustomEvent('ionChange', { detail: { checked: false } }),
        );
      await screen.go();
      expect(screen.stored(MOTTO).connectedMillDevice.stayConnected).toBe(
        false,
      );
    });

    it('is forgotten without a question, and the page closes', async () => {
      await connected();
      await screen.press('GRINDER.FORGET');
      await screen.go(1000);
      expect('connectedMillDevice' in screen.stored(MOTTO)).toBeFalse();
      expect(screen.stored(MOTTO).model).toBe(MODEL.model);
      expect(screen.radio.isConnected(ID)).toBeFalse();
      expect(screen.navigateBack).toHaveBeenCalledOnceWith([
        '/home/profile/mills',
        MOTTO,
      ]);
    });

    it('comes back with its name on Undo', async () => {
      const device = grinderDevice({ label: 'Desk', stayConnected: false });
      await open({ connectedMillDevice: device });
      screen.toast.showUndoToast.and.resolveTo(true);
      await screen.press('GRINDER.FORGET');
      await screen.go();
      expect(screen.stored(MOTTO).connectedMillDevice).toEqual(device);
      expect(screen.announced).toContain('GRINDER.DEVICE_BACK_SCREEN_READER');
    });
  });

  describe('of an archived grinder', () => {
    it('connects nothing and can bring it back', async () => {
      await open({ finished: true });
      expect(screen.shows('GRINDER.ARCHIVED_TEXT')).toBeTrue();
      expect(screen.element.querySelector('ion-toggle')).toBeNull();
      expect(screen.values).toEqual([]);
      await screen.press('GRINDER.BRING_BACK');
      expect(screen.radio.scannedAt).toEqual([]);
      expect(screen.stored(MOTTO).finished).toBeFalse();
      expect(standing()).toBe('GRINDER.AWAY');
      expect(key().textContent.trim()).toBe('CONNECT');
    });
  });

  describe('where it stands', () => {
    it('leads back to where the user came from, and says so', async () => {
      await open({}, { route: { uuid: MOTTO, from: 'mills' } }, {});
      await screen.press('GRINDER.BACK_TO_MILLS');
      expect(screen.navigateBack).toHaveBeenCalledWith('/home/profile/mills');
    });

    it('closes its dialog over a brew, which no link can leave', async () => {
      await open({}, { inModal: true }, { uuid: MOTTO, from: 'brew' });
      expect(screen.text).toMatch(/GRINDER\.TROUBLE_HINT_TIPS\b/);
      await screen.press('GRINDER.TROUBLE');
      expect(screen.shows('GRINDER.TIP_AGAIN')).toBeTrue();
      expect(screen.element.querySelector('app-device-log-link')).toBeNull();
      await screen.press('BREW_LEAVE.BACK');
      expect(screen.dismiss).toHaveBeenCalledWith(undefined, 'closed');
    });

    it('is no page for a grinder without a device', async () => {
      await open({ connectedMillDevice: undefined });
      expect(screen.navigateBack).toHaveBeenCalled();
    });

    it('closes where the device is forgotten elsewhere', async () => {
      const page = await open({}, {}, { uuid: MOTTO, inPane: true });
      let closes = 0;
      page.closed.subscribe(() => closes++);
      await screen.forgetElsewhere(MOTTO);
      expect(closes).toBe(1);
      expect(screen.navigateBack).not.toHaveBeenCalled();
    });

    it('lets the phone disconnect it in the background once it is out of sight', async () => {
      const page = await open();
      await screen.press('CONNECT');
      screen.background();
      await screen.go();
      expect(screen.radio.isConnected(ID)).toBeTrue();
      screen.foreground();
      page.ionViewDidLeave();
      screen.background();
      await screen.go();
      expect(screen.radio.isConnected(ID)).toBeFalse();
    });
  });
});
