import { signal } from '@angular/core';

import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { BrewSources } from '../brew-sources';
import type { ConnectedForBrew } from '../rules/measure-sources';

const { SANREMO_YOU, MOVE2 } = PreparationDeviceType;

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
    connect({ machine: MOVE2 });
    sources.hold();
    connect({ thermometer: true });
    expect(temperature()).toBe('thermometer');
    sources.follow();
    connect({ thermometer: false });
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
    sources.hold();
    expect(pressure()).toBe('pressureSensor');
  });

  describe('of a machine', () => {
    /** Whether it is away, and whether that is so since before the brew. */
    const machineIs = () => {
      const { away, machineMissing } = sources.current();
      const isAway = away.includes('machine');
      return isAway ? (machineMissing ? 'missing' : 'gone') : 'there';
    };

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

    it('that could not be reached say that it is missing, until it answers', () => {
      sources.hold();
      sources.machineUnreachable();
      expect(machineIs()).toBe('missing');

      sources.machineAnswered();
      expect(machineIs()).toBe('there');
    });
  });

  it('hold nothing where nothing is recorded', () => {
    connect({ pressureSensor: true });
    sources.follow();
    connect({ machine: SANREMO_YOU });
    expect(pressure()).toBe('machine');
  });
});
