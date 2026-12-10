import { BluetoothTypes } from '../../classes/devices/types';
import { PreparationDeviceType } from '../../classes/preparationDevice';
import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import { AI_PROVIDER_ENUM } from '../../enums/settings/aiProvider';
import { STARTUP_VIEW_ENUM } from '../../enums/settings/startupView';
import { THEME_MODE_ENUM } from '../../enums/settings/themeMode';
import {
  appearanceState,
  backupState,
  BARISTA_MODE,
  baristaModeEntry,
  beansState,
  brewingState,
  countLine,
  devicesState,
  generalState,
  HUB_GROUPS,
  infoState,
  insightEntries,
  isSettingsGroup,
  privacyState,
  roastingEntries,
  sectionSwitch,
} from '../profile-hub-rules';
import {
  BluetoothDeviceRow,
  DeviceConnection,
  MachineRow,
} from '../settings/device-rules';

const entry = (finished = false) => ({ finished });
const method = (type: PREPARATION_TYPES, finished = false) => ({
  type,
  finished,
});

const machine = (type: PreparationDeviceType): MachineRow => ({
  preparationUuid: type,
  preparationName: type,
  type,
  bluetooth: type === PreparationDeviceType.MOVE2,
});

describe('profile hub rules', () => {
  it('chooses the plural form of the language', () => {
    expect(
      countLine(
        'PROFILE_MILLS',
        Array.from({ length: 21 }, () => entry()),
        'ru',
      ),
    ).toEqual({ key: 'PROFILE_MILLS_COUNT_ONE', params: { count: 21 } });
    expect(
      devicesState(
        {
          bluetooth: [],
          machines: [
            machine(PreparationDeviceType.XENIA),
            machine(PreparationDeviceType.MOVE2),
          ],
        },
        'ar',
      )[1],
    ).toEqual({ key: 'PROFILE_HUB.MACHINES_TWO', params: { count: 2 } });
    expect(
      infoState(
        {
          scale_log: true,
          pressure_log: true,
          temperature_log: true,
          refractometer_log: false,
        },
        'cs',
      ),
    ).toEqual([{ key: 'PROFILE_HUB.LOGS_ON_FEW', params: { count: 3 } }]);
  });

  it('says yesterday for a backup a day old, and counts more days by language', () => {
    const now = Date.UTC(2026, 11, 3, 12);
    const days = (count: number) => now - count * 24 * 60 * 60 * 1000;
    expect(backupState(days(1), now, 'en')).toEqual([
      { key: 'PROFILE_HUB.BACKUP_YESTERDAY' },
    ]);
    expect(backupState(days(21), now, 'ru')).toEqual([
      { key: 'PROFILE_HUB.BACKUP_DAYS_ONE', params: { count: 21 } },
    ]);
  });

  it('counts only active entries, with no line when there are none', () => {
    expect(countLine('PROFILE_MILLS', [], 'en')).toBeUndefined();
    expect(countLine('PROFILE_MILLS', [entry(true)], 'en')).toBeUndefined();
    expect(countLine('PROFILE_MILLS', [entry(), entry(true)], 'en')).toEqual({
      key: 'PROFILE_MILLS_COUNT_ONE',
      params: { count: 1 },
    });
    expect(
      countLine('PROFILE_WATERS', [entry(), entry(), entry()], 'en'),
    ).toEqual({
      key: 'PROFILE_WATERS_COUNT_OTHER',
      params: { count: 3 },
    });
  });

  it('lists the barista mode only for an active Sanremo YOU method', () => {
    expect(baristaModeEntry([])).toBeUndefined();
    expect(
      baristaModeEntry([
        method(PREPARATION_TYPES.V60),
        method(PREPARATION_TYPES.SANREMO_YOU, true),
      ]),
    ).toBeUndefined();
    expect(baristaModeEntry([method(PREPARATION_TYPES.SANREMO_YOU)])).toBe(
      BARISTA_MODE,
    );
  });

  it('lists roasting and reference graphs only while switched on', () => {
    const links = (entries: readonly { link: string }[]) =>
      entries.map((entry) => entry.link);
    expect(roastingEntries({ show_roasting_section: false })).toEqual([]);
    expect(links(roastingEntries({ show_roasting_section: true }))).toEqual([
      '/roasting-section/dashboard',
      '/roasting-section/roasting-machine',
    ]);
    expect(links(insightEntries({ show_graph_section: false }))).toEqual([
      '/home/profile/statistic',
      '/helper',
    ]);
    expect(links(insightEntries({ show_graph_section: true }))).toEqual([
      '/home/profile/statistic',
      '/helper',
      '/home/profile/graph',
    ]);
  });

  it('lists the eight settings groups everyday ones first', () => {
    expect(HUB_GROUPS).toEqual([
      'geraete',
      'bruehen',
      'bohnen',
      'daten',
      'allgemein',
      'darstellung',
      'datenschutz',
      'info',
    ]);
    expect(isSettingsGroup('daten')).toBeTrue();
    expect(isSettingsGroup('settings')).toBeFalse();
    expect(isSettingsGroup(undefined)).toBeFalse();
  });

  it('says which scale is set up and how many machines are linked', () => {
    const scale = (
      connection: DeviceConnection,
      name = '',
    ): BluetoothDeviceRow => ({ kind: BluetoothTypes.SCALE, connection, name });
    expect(devicesState({ bluetooth: [], machines: [] }, 'en')).toEqual([
      { key: 'PROFILE_HUB.NO_SCALE' },
    ]);
    expect(
      devicesState({ bluetooth: [scale('none')], machines: [] }, 'en'),
    ).toEqual([{ key: 'PROFILE_HUB.NO_SCALE' }]);
    expect(
      devicesState(
        {
          bluetooth: [scale('connected', 'Acaia Pearl S')],
          machines: [machine(PreparationDeviceType.SANREMO_YOU)],
        },
        'en',
      ),
    ).toEqual([
      { key: 'PROFILE_HUB.SCALE_CONNECTED', params: { name: 'Acaia Pearl S' } },
      { key: 'PROFILE_HUB.MACHINES_ONE', params: { count: 1 } },
    ]);
    expect(
      devicesState(
        {
          bluetooth: [
            {
              kind: BluetoothTypes.PRESSURE,
              connection: 'connected',
              name: 'P',
            },
            scale('saved', 'Decent'),
          ],
          machines: [
            machine(PreparationDeviceType.XENIA),
            machine(PreparationDeviceType.MOVE2),
          ],
        },
        'en',
      ),
    ).toEqual([
      { key: 'PROFILE_HUB.SCALE_SAVED', params: { name: 'Decent' } },
      { key: 'PROFILE_HUB.MACHINES_OTHER', params: { count: 2 } },
    ]);
  });

  it('describes brewing and beans by their rating scale', () => {
    expect(
      brewingState({
        brew_rating: 5,
        brew_save_automatic_active: false,
        brew_save_automatic_active_delay: 3,
      }),
    ).toEqual([
      { key: 'PROFILE_HUB.RATING_UP_TO', params: { max: 5 } },
      { key: 'PROFILE_HUB.AUTOSAVE_OFF' },
    ]);
    expect(
      brewingState({
        brew_rating: 100,
        brew_save_automatic_active: true,
        brew_save_automatic_active_delay: 3,
      })[1],
    ).toEqual({ key: 'PROFILE_HUB.AUTOSAVE_AFTER', params: { seconds: 3 } });
    expect(beansState({ currency: 'EUR', bean_rating: 10 })).toEqual([
      { key: 'PROFILE_HUB.CURRENCY', params: { currency: 'EUR' } },
      { key: 'PROFILE_HUB.RATING_UP_TO', params: { max: 10 } },
    ]);
  });

  it('counts the days since the automatic backup', () => {
    const now = Date.UTC(2026, 11, 3, 12);
    const hours = (count: number) => now - count * 60 * 60 * 1000;
    expect(backupState(undefined, now, 'en')).toEqual([
      { key: 'PROFILE_HUB.BACKUP_NONE' },
    ]);
    expect(backupState(hours(5), now, 'en')).toEqual([
      { key: 'PROFILE_HUB.BACKUP_TODAY' },
    ]);
    // A clock set back counts as today, never as days ahead.
    expect(backupState(hours(-5), now, 'en')).toEqual([
      { key: 'PROFILE_HUB.BACKUP_TODAY' },
    ]);
    expect(backupState(hours(30), now, 'en')).toEqual([
      { key: 'PROFILE_HUB.BACKUP_YESTERDAY' },
    ]);
    // Calendar days: a backup late yesterday is a day old.
    const midnight = new Date(now).setHours(0, 0, 0, 0);
    expect(backupState(midnight - 60_000, now, 'en')).toEqual([
      { key: 'PROFILE_HUB.BACKUP_YESTERDAY' },
    ]);
    expect(backupState(hours(14 * 24), now, 'en')).toEqual([
      { key: 'PROFILE_HUB.BACKUP_DAYS_OTHER', params: { count: 14 } },
    ]);
  });

  it('names the language and the start screen', () => {
    expect(
      generalState({
        language: 'de',
        startup_view: STARTUP_VIEW_ENUM.BEANS_PAGE,
      }),
    ).toEqual([
      { key: 'PAGE_SETTINGS_LANGUAGE_GERMAN' },
      { key: 'PROFILE_HUB.START_BEANS' },
    ]);
    expect(
      generalState({
        language: 'en',
        startup_view: STARTUP_VIEW_ENUM.SANREMO_YOU,
      }),
    ).toEqual([
      { key: 'PAGE_SETTINGS_LANGUAGE_ENGLISH' },
      { key: 'PROFILE_HUB.START_SANREMO_YOU' },
    ]);
    expect(
      generalState({
        language: 'xx',
        startup_view: 'unknown' as STARTUP_VIEW_ENUM,
      }),
    ).toEqual([]);
  });

  it('names the theme and the announcements where they exist', () => {
    const settings = {
      theme_mode: THEME_MODE_ENUM.DARK,
      text_to_speech_active: true,
    };
    expect(appearanceState(settings, true)).toEqual([
      { key: 'PAGE_SETTINGS_THEME_MODE_DARK' },
      { key: 'PROFILE_HUB.SPEECH_ON' },
    ]);
    expect(appearanceState(settings, false)).toEqual([
      { key: 'PAGE_SETTINGS_THEME_MODE_DARK' },
    ]);
    expect(
      appearanceState(
        { theme_mode: 'OLD' as THEME_MODE_ENUM, text_to_speech_active: false },
        true,
      ),
    ).toEqual([{ key: 'PAGE_SETTINGS_THEME_MODE_DEVICE' }]);
  });

  it('lists what leaves the device', () => {
    const none = {
      matomo_analytics: false,
      visualizer_active: false,
      ai_provider: AI_PROVIDER_ENUM.APPLE_INTELLIGENCE,
      brew_by_weight_webhook: { active: false },
    } as Parameters<typeof privacyState>[0];
    expect(privacyState(none)).toEqual([{ key: 'PROFILE_HUB.SENDS_NOTHING' }]);
    expect(
      privacyState({
        ...none,
        matomo_analytics: true,
        visualizer_active: true,
        ai_provider: AI_PROVIDER_ENUM.OPENAI,
        brew_by_weight_webhook: { active: true },
      } as Parameters<typeof privacyState>[0]),
    ).toEqual([
      {
        key: 'PROFILE_HUB.SENDS',
        params: { names: 'Matomo, Visualizer, AI, Webhook' },
      },
    ]);
  });

  it('counts the logs switched on', () => {
    const logs = {
      scale_log: false,
      pressure_log: false,
      temperature_log: false,
      refractometer_log: false,
    };
    expect(infoState(logs, 'en')).toEqual([{ key: 'PROFILE_HUB.LOGS_OFF' }]);
    expect(infoState({ ...logs, scale_log: true }, 'en')).toEqual([
      { key: 'PROFILE_HUB.LOGS_ON_ONE', params: { count: 1 } },
    ]);
    expect(
      infoState({ ...logs, scale_log: true, refractometer_log: true }, 'en'),
    ).toEqual([{ key: 'PROFILE_HUB.LOGS_ON_OTHER', params: { count: 2 } }]);
  });

  it('records the water in the brew parameters only when water is switched on', () => {
    expect(sectionSwitch('show_water_section', true)).toEqual({
      show_water_section: true,
      manage_parameters: { water: true },
    });
    expect(sectionSwitch('show_water_section', false)).toEqual({
      show_water_section: false,
    });
    expect(sectionSwitch('show_graph_section', true)).toEqual({
      show_graph_section: true,
    });
  });
});
