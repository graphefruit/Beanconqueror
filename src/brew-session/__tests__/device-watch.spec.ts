import { FakeThermometer } from '../../stores/devices/__tests__/fake-devices';
import { advance, useFakeClock } from '../../test-utils/fake-clock';
import type { DeviceChange } from '../device-watch';
import type { FormerForm } from '../former-form';
import { RESTART_MS } from './brew-with-sensors';
import { RecordedPressure, RecordedScale } from './recorded-devices';
import { SessionByHand } from './session-by-hand';
import { twoScales } from './two-scales';

/** What a brew does as a device connects or its connection goes. The whole brews are in scale-connection*. */
describe('A device that comes or goes while a brew session is open', () => {
  let hand: SessionByHand;
  let followed: DeviceChange[];

  useFakeClock();

  beforeEach(() => open());

  afterEach(() => hand.run.dispose());

  function open(settings = {}): void {
    hand?.run.dispose();
    hand = new SessionByHand({ settings });
    followed = [];
    const form: Partial<FormerForm> = {
      deviceFollowed: (change) => followed.push(change),
    };
    hand.run.follow(form as FormerForm);
  }

  const comes = (scale: RecordedScale) => {
    hand.devices.setScale(scale);
    hand.deviceChanges$.next({ device: 'scale', came: true });
  };
  const goes = () => {
    hand.devices.setScale(null);
    hand.deviceChanges$.next({ device: 'scale', came: false });
  };
  const weighs = (scale: RecordedScale, grams: number) => {
    scale.put({ brew: grams });
    scale.report();
  };
  const recorded = () =>
    hand.run.parts.recorder.flow.weight.map((sample) => sample.actual_weight);

  it('is shown before the brew if it is a scale, which is told nothing', () => {
    const scale = new RecordedScale();
    comes(scale);
    weighs(scale, 18);

    expect(hand.run.readings.latest().weight).toBe(18);
    expect(recorded()).toEqual([]);
    expect(scale.commands).toEqual([]);
    expect(followed).toEqual([{ device: 'scale', came: true }]);
  });

  it('records a running brew if it is a scale, and each of its readings once', async () => {
    await hand.run.start('button');
    await advance(1000);
    const scale = new RecordedScale();
    comes(scale);
    weighs(scale, 2);
    weighs(scale, 3);

    expect(recorded()).toEqual([2, 3]);
  });

  it('gives the running brew its last grams as it goes, of which a view hears at once', async () => {
    const scale = new RecordedScale();
    comes(scale);
    await hand.run.start('button');
    await advance(1000);
    weighs(scale, 2);
    weighs(scale, 3);
    expect(hand.run.measured().beverage).not.toBe(3);

    goes();
    expect(hand.run.measured().beverage).toBe(3);
    expect(hand.run.readings.latest().weight).toBeUndefined();
  });

  it('is heard no more as it goes, and has to weigh something first once it is back', () => {
    const scale = new RecordedScale();
    comes(scale);
    weighs(scale, 18);

    goes();
    expect(scale.timerEvent.observed).toBeFalse();
    comes(scale.connectedAgain());
    expect(hand.run.readings.latest().weight).toBeUndefined();
  });

  it('is not used if it is another scale than that of the recording', async () => {
    open({
      scale_id: 'espresso',
      ...twoScales({ espresso: 'espresso', filter: 'filter' }),
    });
    comes(new RecordedScale('espresso'));
    await hand.run.start('button');
    goes();
    followed.length = 0;

    const other = new RecordedScale('filter');
    comes(other);
    weighs(other, 5);

    expect(recorded()).toEqual([]);
    expect(followed).toEqual([]);
    expect(hand.happened.at(-1)).toContain('it is not used');
  });

  it('starts to send if it is a pressure sensor, and is heard no more once it has gone', async () => {
    await hand.run.open();
    const sensor = new RecordedPressure();
    hand.devices.setPressureDevice(sensor);
    hand.deviceChanges$.next({ device: 'pressure', came: true });
    await advance(RESTART_MS);
    expect(sensor.commands).toEqual(['DISABLE', 'ENABLE']);

    hand.devices.setPressureDevice(null);
    hand.deviceChanges$.next({ device: 'pressure', came: false });
    expect(sensor.pressureChange.observed).toBeFalse();
    expect(followed.map(({ came }) => came)).toEqual([true, false]);
  });

  it('measures a running brew if it is a thermometer, until it goes', async () => {
    await hand.run.open();
    await hand.run.start('button');
    const thermometer = new FakeThermometer();
    hand.devices.setTemperatureDevice(thermometer);
    hand.deviceChanges$.next({ device: 'temperature', came: true });
    expect(thermometer.temperatureChange.observed).toBeTrue();

    hand.devices.setTemperatureDevice(null);
    hand.deviceChanges$.next({ device: 'temperature', came: false });
    expect(thermometer.temperatureChange.observed).toBeFalse();
  });

  it('changes nothing any more once the session has ended', () => {
    hand.run.dispose();
    const scale = new RecordedScale();
    comes(scale);

    expect(hand.deviceChanges$.observed).toBeFalse();
    expect(scale.flowChange.observed).toBeFalse();
    expect(followed).toEqual([]);
  });
});
