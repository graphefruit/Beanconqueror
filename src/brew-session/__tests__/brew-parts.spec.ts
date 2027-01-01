import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import {
  FakePressure,
  FakeScale,
  FakeThermometer,
} from '../../stores/devices/__tests__/fake-devices';
import { NO_SUPPLIERS } from '../../test-utils/no-suppliers';
import { BARISTA_SERIES } from '../brew-modes';
import { RecordedScale } from './recorded-devices';
import { SessionByHand } from './session-by-hand';
import { twoScales } from './two-scales';

const { METICULOUS, SANREMO_YOU } = PreparationDeviceType;
const { POUR_OVER } = PREPARATION_STYLE_TYPE;
const NOTHING_STARTS = {
  machine: false,
  scaleWeight: false,
  pressure: false,
  temperature: false,
};

/**
 * What the parts of a brew ask each other: who measures it, and what starts it. What the news
 * of one part mean for the others is held by the specs of whole brews.
 */
describe('The parts of a brew', () => {
  let hand: SessionByHand;

  /** Who measures the brew now, and what would start it. */
  const inReach = () => hand.run.parts.inReach();
  const triggers = () => hand.run.parts.triggers();

  beforeEach(() => (hand = new SessionByHand()));

  afterEach(() => hand.run.dispose());

  it('have the weight from a scale, else from a machine that weighs', () => {
    expect(inReach().weight).toBeNull();
    expect(triggers()).toEqual(NOTHING_STARTS);

    hand.connect(new FakeScale());
    expect(inReach().weight).toBe('scale');

    hand.connect(null);
    hand.connectMachine({ type: SANREMO_YOU, connected: true, driver: {} });
    expect(inReach().weight).toBeNull();

    hand.connectMachine({ type: METICULOUS, connected: true, driver: {} });
    expect(inReach().weight).toBe('machine');
  });

  it('count another scale than that of the recording as none, until that is thrown away', () => {
    hand.set({
      scale_id: 'scale',
      ...twoScales({ espresso: 'scale', filter: 'other' }),
    });
    hand.connect(new RecordedScale('scale'));
    const { scaleLink } = hand.run.parts;
    scaleLink.holdForRecording();

    hand.connect(new RecordedScale('other'));
    expect(inReach().weight).toBeNull();

    scaleLink.releaseRecording();
    expect(inReach().weight).toBe('scale');
  });

  it('have a scale at hand to weigh beans on, but none that came back silent', () => {
    const { parts } = hand.run;
    const scale = new RecordedScale();
    expect(parts.scaleAtHand()).toBeFalse();
    hand.connect(scale);
    expect(parts.scaleAtHand()).toBeTrue();

    parts.scaleLink.holdForRecording();
    hand.connect(null);
    const again = scale.connectedAgain();
    hand.connect(again);
    expect(parts.scaleAtHand()).toBeFalse();
    again.report();
    expect(parts.scaleAtHand()).toBeTrue();
  });

  it('follow what comes, goes and is chosen meanwhile', () => {
    hand.set({
      pressure_threshold_active: true,
      temperature_threshold_active: true,
      bluetooth_scale_listening_threshold_active: true,
    });
    hand.connect(new FakeScale());
    hand.devices.setPressureDevice(new FakePressure());
    hand.devices.setTemperatureDevice(new FakeThermometer());
    expect(triggers()).toEqual({
      machine: false,
      scaleWeight: true,
      pressure: true,
      temperature: true,
    });

    // Its pressure belongs to an espresso alone.
    hand.choose({ style: POUR_OVER });
    expect(inReach().pressure).toBeNull();
    expect(triggers().pressure).toBeFalse();

    hand.connect(null);
    hand.devices.setTemperatureDevice(null);
    expect(triggers()).toEqual(NOTHING_STARTS);
  });

  it('are started by a machine that reports its shots, and then by nothing else', () => {
    hand.run.dispose();
    hand = new SessionByHand({
      mode: BARISTA_SERIES,
      settings: { bluetooth_scale_listening_threshold_active: true },
    });
    hand.connect(new FakeScale());

    hand.connectMachine({ type: SANREMO_YOU, connected: true, driver: {} });

    expect(triggers()).toEqual({ ...NOTHING_STARTS, machine: true });
  });

  it('are started by the scale in the place of a machine that is away, however that shows', () => {
    hand.set({ bluetooth_scale_listening_threshold_active: true });
    hand.connect(new FakeScale());
    const machine = { type: SANREMO_YOU, driver: {} };
    hand.connectMachine({ ...machine, connected: true });
    expect(triggers().scaleWeight).toBeFalse();
    expect(hand.run.offers().has('waitForScale')).toBeFalse();

    // It sends nothing any more, which its connection does not say.
    hand.run.parts.brewSources.machineLost();
    expect(triggers().scaleWeight).toBeTrue();
    expect(hand.run.offers().has('waitForScale')).toBeTrue();

    hand.run.parts.brewSources.machineAnswered();
    expect(triggers().scaleWeight).toBeFalse();

    hand.connectMachine({ ...machine, connected: false });
    expect(triggers().scaleWeight).toBeTrue();
  });

  it('count every device as there in a browser, which has none', () => {
    hand.run.dispose();
    hand = new SessionByHand({ hasBluetooth: false });
    hand.choose({ style: POUR_OVER });

    expect(inReach()).toEqual({
      ...NO_SUPPLIERS,
      weight: 'scale',
      temperature: 'thermometer',
    });
    expect(hand.run.parts.scaleAtHand()).toBeTrue();
    // Its pressure sensor as well, though this is no espresso.
    expect(hand.run.sources().unused).toEqual([
      { device: 'pressureSensor', why: 'espressoOnly' },
    ]);
  });
});
