import { MACHINE_FACES } from '../../../app/brew/machines/machine-faces';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import type { IPreparationDeviceBrew } from '../../../interfaces/brew/iPreparationDeviceBrew';
import { TargetFacts, targetOf } from '../brew-target-rules';
import { entryWith } from './played-brew';

const { SANREMO_YOU, METICULOUS, XENIA, MOVE2, GAGGIMATE } =
  PreparationDeviceType;
const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;
const ON = { active: true, url: 'http://plug.local' };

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

const at = (type: PreparationDeviceType, params = {}) =>
  ({ type, params }) as IPreparationDeviceBrew;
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
      { active: true, url: undefined },
    ]) {
      expect(target(undefined, { webhook })).toBeUndefined();
    }
  });

  it('is the water of any other brew, whatever the webhook does there', () => {
    expect(target(undefined, { style: POUR_OVER, webhook: ON })).toBe('water');
    expect(target(undefined, { style: undefined })).toBe('water');
  });
});
