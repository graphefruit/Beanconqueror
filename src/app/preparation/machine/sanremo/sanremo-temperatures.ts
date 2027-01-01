import {
  SANREMO_STEAM_PRESSURE_RANGE,
  SANREMO_TEMPERATURE_RANGE,
} from '../../../../classes/preparationDevice/sanremo/sanremo-api';
import type { YoumodState } from '../../../../classes/preparationDevice/sanremo/youmod-telemetry';
import type { AppText } from '../../../../interfaces/i18n/appText';
import { numberText } from '../../../../stores/core/number-text';
import {
  setpointsRead,
  type SanremoSetpointKey,
  type SanremoTelemetry,
} from '../../../../stores/sanremo/sanremo-machine-rules';
import type { SanremoMachine } from '../../../../stores/sanremo/sanremo-machines.service';
import type { SanremoTempRow } from './sanremo-temp-sheet.component';

/**
 * What a Sanremo YOU is set to and what it has right now: read, sent, and in words, for its own
 * page and for whoever else leads to its temperatures.
 */

const TARGETS = { coffee: 'coffeeBoiler', group: 'group' } as const;

/** One setpoint as the machine holds it. */
export function readSetpoint(
  device: SanremoMachine['device'],
  key: SanremoSetpointKey,
): Promise<number> {
  return key === 'steam'
    ? device.getSteamPressure()
    : device.getApiTemperature(TARGETS[key]);
}

/** All of them, one by one, see setpointsRead(). */
export async function readSetpoints(
  device: SanremoMachine['device'],
): Promise<ReturnType<typeof setpointsRead>> {
  const [coffee, group, steam] = await Promise.allSettled([
    readSetpoint(device, 'coffee'),
    readSetpoint(device, 'group'),
    readSetpoint(device, 'steam'),
  ]);
  return setpointsRead({ coffee, group, steam });
}

/** Rejects where the machine does not take it, and resolves how reading it back went. */
export async function sendSetpoint(
  device: SanremoMachine['device'],
  key: SanremoSetpointKey,
  value: number,
): Promise<PromiseSettledResult<number>> {
  if (key === 'steam') {
    await device.setSteamPressure(value);
  } else {
    await device.setApiTemperature(TARGETS[key], value);
  }
  const [readBack] = await Promise.allSettled([readSetpoint(device, key)]);
  return readBack;
}

export interface TemperatureWords {
  readonly text: AppText;
  readonly language: string;
}

/** What the machine reports now, each with its unit. */
export type ActualTexts = Partial<
  Record<SanremoSetpointKey | 'boiler', string>
>;

/** "93,0": one decimal in the language of the app. */
export function decimalText(value: number, language: string): string {
  return numberText(value, language, { min: 1, max: 1 });
}

export function celsiusText(value: number, language: string): string {
  return `${decimalText(value, language)}\u00a0°C`;
}

function barText(value: number, language: string): string {
  return `${decimalText(value, language)}\u00a0bar`;
}

export function actualTexts(
  telemetry: SanremoTelemetry | undefined,
  youmod: YoumodState | undefined,
  { text, language }: TemperatureWords,
): ActualTexts {
  const group = youmod?.groupCelsius;
  const steamBar = telemetry?.steamBar;
  const steamCelsius = telemetry?.steamCelsius;
  return {
    coffee: telemetry && celsiusText(telemetry.coffeeCelsius, language),
    group: group === undefined ? undefined : celsiusText(group, language),
    steam: steamBar === undefined ? undefined : barText(steamBar, language),
    boiler:
      steamCelsius === undefined
        ? undefined
        : text('SANREMO_MACHINE_STEAM_BOILER', {
            celsius: `${Math.round(steamCelsius)}\u00a0°C`,
          }),
  };
}

/** The rows of the sheet "Temperatures and steam", with what the machine reports. */
export function temperatureRows(
  actual: ActualTexts,
  { text, language }: TemperatureWords,
): SanremoTempRow[] {
  const withActual = (range: string, now: string | undefined) =>
    now ? text('SANREMO_MACHINE_RANGE_ACTUAL', { range, actual: now }) : range;
  const { min, max } = SANREMO_TEMPERATURE_RANGE;
  const range = `${min}–${max}\u00a0°C`;
  const celsius = {
    min,
    max,
    step: 0.1,
    unit: '°C',
    unitName: text('SANREMO_MACHINE_DEGREES'),
    format: (value: number) => celsiusText(value, language),
  };
  const steam = SANREMO_STEAM_PRESSURE_RANGE;
  const steamRange = `${decimalText(steam.min, language)}–${barText(steam.max, language)}`;
  return [
    {
      key: 'coffee',
      label: text('SANREMO_MACHINE_COFFEE_BOILER'),
      line: withActual(range, actual.coffee),
      ...celsius,
    },
    {
      key: 'group',
      label: text('SANREMO_MACHINE_GROUP'),
      line: withActual(range, actual.group),
      ...celsius,
    },
    {
      key: 'steam',
      label: text('SANREMO_MACHINE_STEAM'),
      line: [withActual(steamRange, actual.steam), actual.boiler]
        .filter(Boolean)
        .join(' · '),
      min: steam.min,
      max: steam.max,
      step: 0.1,
      unit: 'bar',
      unitName: 'bar',
      format: (value: number) => barText(value, language),
    },
  ];
}
