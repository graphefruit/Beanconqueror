import { MACHINE_FACES } from '../../../app/brew/machines/machine-faces';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import type { IPreparationDeviceBrew } from '../../../interfaces/brew/iPreparationDeviceBrew';
import type { BrewEntry } from '../brew-entry';
import { stopAt, stopGrams, TargetFacts, targetOf } from '../brew-target-rules';
import { entryWith } from './played-brew';

const { SANREMO_YOU, METICULOUS, XENIA, MOVE2, GAGGIMATE } =
  PreparationDeviceType;
const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;
const ON = { active: true, url: 'http://plug.local', defaultTargetWeight: 0 };

function target(
  machine?: IPreparationDeviceBrew,
  facts: Partial<TargetFacts> = {},
) {
  return targetOf(entryWith(machine && { machine }), {
    style: ESPRESSO,
    faces: MACHINE_FACES,
    webhook: undefined,
    ...facts,
  });
}

const at = (type: PreparationDeviceType, params = {}) => ({ type, params });
const program = (selectedMode: SanremoYOUMode) =>
  at(SANREMO_YOU, { selectedMode });

describe('the weight that a brew leads to', () => {
  it('is that of the machine wherever the app stops it at one, also where none is set', () => {
    for (const machine of [
      program(SanremoYOUMode.PROFILE_P1_CONTROLLING),
      program(SanremoYOUMode.MANUAL_CONTROLLING),
      at(XENIA, { scriptStartId: 1 }),
      at(MOVE2),
    ]) {
      expect(target(machine, { webhook: ON })).toBe('machine');
      // A machine can also stop a filter.
      expect(target(machine, { style: POUR_OVER })).toBe('machine');
    }
  });

  it('is that of the webhook for an espresso that no machine ends', () => {
    for (const machine of [
      undefined,
      program(SanremoYOUMode.LISTENING),
      at(XENIA, { scriptStartId: 0 }),
      at(GAGGIMATE),
    ]) {
      expect(target(machine, { webhook: ON })).toBe('webhook');
      expect(target(machine)).toBeUndefined();
    }
  });

  it('is none at a machine that ends its shots by itself', () => {
    const machine = at(METICULOUS, { chosenProfileId: 'classic' });

    expect(target(machine, { webhook: ON })).toBeUndefined();
  });

  it('is none with a webhook that is off or has no address', () => {
    for (const webhook of [
      { ...ON, active: false },
      { ...ON, url: ' ' },
      { ...ON, url: undefined },
    ]) {
      expect(target(undefined, { webhook })).toBeUndefined();
    }
  });

  it('is the water of any other brew, whatever the webhook does there', () => {
    expect(target(undefined, { style: POUR_OVER, webhook: ON })).toBe('water');
    expect(target(undefined, { style: undefined })).toBe('water');
  });
});

describe('the grams that end the shot of a brew', () => {
  const grams = (
    entry: Partial<BrewEntry>,
    facts: Partial<TargetFacts> = {},
  ): number =>
    stopGrams(entryWith(entry), {
      style: ESPRESSO,
      faces: MACHINE_FACES,
      webhook: { ...ON, defaultTargetWeight: 30 },
      ...facts,
    });
  const stoppedAt = (stopAtWeight: number) =>
    at(SANREMO_YOU, {
      selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING,
      stopAtWeight,
    });

  it('are those of its machine, also where that has none', () => {
    expect(grams({ machine: stoppedAt(40), webhookGrams: 33 })).toBe(40);
    expect(grams({ machine: stoppedAt(0) })).toBe(0);
  });

  it('are those of the webhook without one: of this brew, else of the settings', () => {
    expect(grams({ webhookGrams: 33 })).toBe(33);
    expect(grams({})).toBe(30);
    // An earlier version has stored the text of its field.
    const webhook = { ...ON, defaultTargetWeight: '30,5' as never };
    expect(grams({}, { webhook })).toBe(30.5);
  });

  it('are none where nothing ends it, or only its water leads somewhere', () => {
    expect(grams({ webhookGrams: 33 }, { webhook: undefined })).toBe(0);
    expect(grams({ webhookGrams: 33 }, { style: POUR_OVER })).toBe(0);
  });
});

describe('the grams at which something stops a brew', () => {
  const webhook = { ...ON, defaultTargetWeight: 30 };
  const grams = (entry: Partial<BrewEntry>, facts: Partial<TargetFacts> = {}) =>
    stopAt(entryWith(entry), { faces: MACHINE_FACES, webhook, ...facts });
  const stoppedAt = (stopAtWeight: number) =>
    at(MOVE2, { stopAtWeight, preinfusion: false });

  it('are those of its machine, 0 where that is switched off', () => {
    expect(grams({ machine: stoppedAt(40) })).toBe(40);
    expect(grams({ machine: stoppedAt(0) })).toBe(0);
  });

  it('are those of the webhook without one, which goes by the water of a filter as well', () => {
    expect(grams({ webhookGrams: 33 })).toBe(33);
    expect(grams({ machine: program(SanremoYOUMode.LISTENING) })).toBe(30);
  });

  it('are none where nobody stops it', () => {
    expect(grams({}, { webhook: undefined })).toBeUndefined();
    expect(grams({ machine: at(METICULOUS) })).toBeUndefined();
  });
});
