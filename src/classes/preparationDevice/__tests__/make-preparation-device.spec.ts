import { HttpClient } from '@angular/common/http';
import { Type } from '@angular/core';

import { makePreparationDevice, PreparationDeviceType } from '..';
import { Preparation } from '../../preparation/preparation';
import { GaggimateDevice } from '../gaggimate/gaggimateDevice';
import { GaggiuinoDevice } from '../gaggiuino/gaggiuinoDevice';
import { MeticulousDevice } from '../meticulous/meticulousDevice';
import { Move2Device } from '../move2/move2Device';
import { PreparationDevice } from '../preparationDevice';
import { SanremoYOUDevice } from '../sanremo/sanremoYOUDevice';
import { XeniaDevice } from '../xenia/xeniaDevice';

const MACHINES: Record<
  Exclude<PreparationDeviceType, PreparationDeviceType.NONE>,
  Type<PreparationDevice>
> = {
  XENIA: XeniaDevice,
  METICULOUS: MeticulousDevice,
  SANREMO_YOU: SanremoYOUDevice,
  GAGGIUINO: GaggiuinoDevice,
  MOVE2: Move2Device,
  GAGGIMATE: GaggimateDevice,
};

function made(type: PreparationDeviceType): PreparationDevice | null {
  const preparation = new Preparation();
  preparation.connectedPreparationDevice.url = 'http://192.168.0.2';
  return makePreparationDevice(type, {} as HttpClient, preparation);
}

describe('makePreparationDevice', () => {
  for (const [type, machine] of Object.entries(MACHINES)) {
    it(`makes the machine of the kind ${type}`, () => {
      expect(made(type as PreparationDeviceType)).toBeInstanceOf(machine);
    });
  }

  it('makes none for a preparation without a machine', () => {
    expect(made(PreparationDeviceType.NONE)).toBeNull();
  });
});
