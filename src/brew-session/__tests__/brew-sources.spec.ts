import { signal } from '@angular/core';

import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { BrewSources } from '../brew-sources';
import type { ConnectedForBrew } from '../rules/measure-sources';
import { howMachineStands } from './how-machine-stands';

const { METICULOUS, MOVE2, SANREMO_YOU } = PreparationDeviceType;

/** Who delivers which value follows from the rules; this is about when they are asked. */
describe('BrewSources', () => {
  const connected = signal<ConnectedForBrew>(undefined);
  let sources: BrewSources;

  const connect = (devices: Partial<ConnectedForBrew>) =>
    connected.update((before) => ({ ...before, ...devices }));
  const pressure = () => sources.current().pressure;
  const temperature = () => sources.current().temperature;

  beforeEach(() => {
    connected.set({
      machine: undefined,
      machineAway: false,
      scale: false,
      scaleSilent: false,
      twoWeights: false,
      pressureSensor: false,
      thermometer: false,
      espresso: true,
      barista: false,
    });
    sources = new BrewSources(connected);
  });

  it('follow whatever connects before a recording', () => {
    expect(pressure()).toBeNull();
    connect({ pressureSensor: true });
    expect(pressure()).toBe('pressureSensor');
    connect({ machine: SANREMO_YOU });
    expect(pressure()).toBe('machine');
    connect({ machine: undefined, espresso: false });
    expect(pressure()).toBeNull();
  });

  it('stay with who measures while a brew is recorded, until its release', () => {
    connect({ pressureSensor: true });
    sources.hold();
    connect({ machine: SANREMO_YOU, espresso: false });
    sources.follow();
    expect(pressure()).toBe('pressureSensor');

    sources.release();
    expect(pressure()).toBe('machine');
  });

  it('stay also with who joined the recording, once they were told', () => {
    connect({ machine: MOVE2, machineAway: true });
    sources.hold();
    connect({ thermometer: true });
    expect(temperature()).toBe('thermometer');
    sources.follow();
    connect({ thermometer: false, machineAway: false });
    sources.follow();
    // Its machine has a temperature of its own, but only that of the start.
    expect(temperature()).toBe('thermometer');
  });

  it('begin anew with a recording that follows another one without a release', () => {
    connect({ pressureSensor: true });
    sources.hold();
    connect({ machine: SANREMO_YOU });
    sources.hold();
    expect(pressure()).toBe('machine');
  });

  it('know after a release as well that the machine has gone, which its connection does not say', () => {
    connect({ machine: SANREMO_YOU, pressureSensor: true });
    sources.machineLost();
    sources.hold(true);
    sources.release();
    expect(sources.current().machineMissing).toBeTrue();
    expect(pressure()).toBe('pressureSensor');

    sources.machineAnswered();
    expect(pressure()).toBe('machine');
  });

  describe('when the machine cannot be reached as the brew begins', () => {
    const water = () =>
      [sources.current().water, ...sources.current().away] as const;

    beforeEach(() => {
      connect({ machine: SANREMO_YOU, pressureSensor: true });
      sources.hold();
      expect(pressure()).toBe('machine');
      sources.machineUnreachable();
    });

    it('take what they can from the devices beside it, and await the rest from it', () => {
      expect(pressure()).toBe('pressureSensor');
      expect(water()).toEqual(['machine', 'machine']);
    });

    it('stay with those once it answers, which then brings the rest', () => {
      sources.machineAnswered();
      sources.follow();
      expect(pressure()).toBe('pressureSensor');
      expect(water()).toEqual(['machine']);
    });

    it('take all of it from the machine again after the release', () => {
      sources.release();
      expect(pressure()).toBe('machine');
      expect(water()).toEqual(['machine']);
    });

    it('take all of it from the machine as well where that answers before its shot', () => {
      sources.machineReachable();
      expect(pressure()).toBe('machine');
      expect(water()).toEqual(['machine']);
    });

    it('stay those of the kind of brew that has begun, also where that answers before its shot', () => {
      connect({ espresso: false });
      sources.machineReachable();
      expect(sources.current().kind.espresso).toBeTrue();
    });

    it('stay with a device that has gone by the time they are told so again', () => {
      connect({ pressureSensor: false });
      sources.machineUnreachable();
      expect(pressure()).toBe('pressureSensor');
    });

    it('take what they can also from a device that connects before it answers', () => {
      expect(temperature()).toBe('machine');
      connect({ thermometer: true });
      sources.follow();
      sources.machineAnswered();
      expect(temperature()).toBe('thermometer');
    });
  });

  it('take nothing from a machine either that is out of reach before the brew begins', () => {
    connect({ machine: SANREMO_YOU, pressureSensor: true });
    sources.machineUnreachable();
    expect(pressure()).toBe('pressureSensor');
    connect({ pressureSensor: false });
    expect(pressure()).withContext('nothing is held yet').toBe('machine');

    connect({ pressureSensor: true });
    sources.hold(true);
    expect(pressure()).toBe('pressureSensor');
  });

  it('take all of it from a machine that was out of reach at the tap, but is back by the start', () => {
    connect({ machine: SANREMO_YOU, pressureSensor: true });
    sources.machineUnreachable();
    sources.hold(false);
    expect(pressure()).toBe('machine');
  });

  describe('of a machine', () => {
    const machineIs = () => howMachineStands(sources.current());

    beforeEach(() => connect({ machine: MOVE2 }));

    it('that is out of reach as the brew begins say that it is missing, until it has sent something', () => {
      connect({ machineAway: true });
      sources.hold();
      expect(machineIs()).toBe('missing');

      connect({ machineAway: false });
      sources.machineAnswered();
      expect(machineIs()).toBe('there');

      connect({ machineAway: true });
      expect(machineIs()).toBe('gone');
    });

    it('that goes in the brew say only that it is away', () => {
      sources.hold();
      connect({ machineAway: true });
      expect(machineIs()).toBe('gone');
    });

    it('that could not be reached say that it is missing, also once that is told as a loss', () => {
      sources.hold();
      sources.machineUnreachable();
      sources.machineLost();
      expect(machineIs()).toBe('missing');

      sources.machineAnswered();
      sources.machineLost();
      expect(machineIs()).toBe('gone');
    });

    it('that answers no more say so until it sends something again, also once the recording is thrown away', () => {
      sources.hold();
      sources.machineLost();
      expect(machineIs()).toBe('gone');
      expect(sources.current().clock)
        .withContext('nobody measures then')
        .toBeNull();

      sources.machineAnswered();
      expect(machineIs()).toBe('there');

      sources.machineLost();
      sources.release();
      expect(machineIs()).toBe('missing');
    });

    it('that goes in the brew say that it is there once its connection does, though it has sent nothing since', () => {
      sources.hold();
      connect({ machineAway: true });
      sources.machineLost();
      expect(machineIs()).toBe('gone');

      connect({ machineAway: false });
      sources.follow();
      expect(machineIs()).toBe('there');
    });

    it('that was lost before the brew say that it is there as that begins, unless its driver has not got it yet', () => {
      sources.machineLost();
      sources.hold(true);
      expect(machineIs()).toBe('missing');

      sources.hold(false);
      expect(machineIs()).toBe('there');
    });

    describe('that is let go, as it is looked for again or another method is chosen,', () => {
      it('say no more that it was lost', () => {
        sources.hold();
        sources.machineLost();
        sources.machineGoes();
        expect(machineIs()).toBe('there');
      });

      it('say no more that it sends something, where it was looked for in vain', () => {
        connect({ machineAway: true });
        sources.machineAnswered();
        expect(machineIs()).toBe('there');

        sources.machineGoes();
        expect(machineIs()).toBe('missing');
      });

      it('say on that it is missing where the brew that runs could not reach it', () => {
        sources.machineUnreachable();
        sources.machineGoes();
        expect(machineIs()).withContext('before the brew').toBe('there');

        sources.hold();
        sources.machineUnreachable();
        sources.machineGoes();
        expect(machineIs()).toBe('missing');
      });
    });

    describe('that was looked for in vain before the brew', () => {
      beforeEach(() => connect({ machineAway: true, thermometer: true }));

      it('take what it sends all the same, from its first reading on', () => {
        sources.hold();
        sources.machineAnswered();
        expect(machineIs()).toBe('there');
        expect(pressure()).toBe('machine');

        sources.machineLost();
        expect(machineIs()).toBe('gone');
      });

      it('begin with all of it where it answers before its shot', () => {
        connect({ machine: METICULOUS, scale: true });
        sources.machineUnreachable();
        sources.hold(true);
        expect(sources.current().weight).toBe('scale');

        sources.machineReachable();
        expect(sources.current().weight).toBe('machine');
        expect(machineIs()).toBe('there');
      });

      it('take nothing of that into the next brew, which it has to answer as well', () => {
        sources.hold();
        sources.machineAnswered();
        sources.release();
        sources.hold();
        expect(machineIs()).toBe('missing');
      });

      it('begin with who a view has shown before, where it sends something by then', () => {
        connect({ machine: METICULOUS, scale: true });
        sources.machineAnswered();
        const { weight } = sources.current();
        expect(weight).toBe('machine');

        sources.hold();
        expect(sources.current().weight).toBe(weight);
        expect(machineIs()).toBe('there');
      });

      it('begin without it where its driver has lost it since it has sent something', () => {
        connect({ machine: METICULOUS, scale: true });
        sources.machineAnswered();
        sources.hold(true);
        expect(sources.current().weight).toBe('scale');
        expect(machineIs()).toBe('missing');
      });
    });
  });

  it('hold nothing where nothing is recorded', () => {
    connect({ pressureSensor: true });
    sources.follow();
    connect({ machine: SANREMO_YOU });
    expect(pressure()).toBe('machine');
  });
});
