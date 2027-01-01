import type { Position } from '@capacitor/geolocation';
import { GeolocationWeb } from '@capacitor/geolocation/dist/esm/web';

import { UILog } from '../../../services/uiLog';
import { kitchen, withBrew } from '../../../test-utils/brew-form-data';
import {
  BrewFormHarness,
  StoredForBrewing,
} from '../../../test-utils/brew-form-harness';
import { BrewForm } from '../../../test-utils/brew-screen-drivers';
import { createMockUILog } from '../../../test-utils/mock-services';
import { STORED_BREW } from '../../../test-utils/stored-entries';

/** All that a brew keeps of the place where it was made. */
const PLACE = {
  latitude: 52.123456,
  longitude: 13.654321,
  accuracy: 5,
  altitude: 34,
  altitudeAccuracy: 3,
  heading: 270,
  speed: 1.5,
};
const NOWHERE = {
  latitude: null,
  longitude: null,
  accuracy: null,
  altitude: null,
  altitudeAccuracy: null,
  heading: null,
  speed: null,
} as const;
const FOUND = { timestamp: 0, coords: PLACE } as unknown as Position;

const NOT_FOUND = 'BREW - No Coordinates found';
const ONCE_MORE = 'BREW - Try to get coordinates with low accuracy';

describe('The place of a brew', () => {
  let form: BrewFormHarness;
  let stored: StoredForBrewing;
  /** The phone looks for its place. */
  let locate: jasmine.Spy<GeolocationWeb['getCurrentPosition']>;
  let log: ReturnType<typeof createMockUILog>;

  beforeEach(async () => {
    locate = spyOn(GeolocationWeb.prototype, 'getCurrentPosition');
    locate.and.resolveTo(FOUND);
    // It loads in real time, which the clock of the form does not wait for.
    const { Geolocation } = await import('@capacitor/geolocation');
    await Geolocation.getCurrentPosition();
    locate.calls.reset();
    log = createMockUILog();
    form = new BrewFormHarness();
    stored = kitchen();
    stored.settings.track_brew_coordinates = true;
  });

  afterEach(() => form.close());

  async function openNew(): Promise<void> {
    await form.store(stored, [{ provide: UILog, useValue: log }]);
    await form.open();
  }

  /** How exactly the phone was asked for its place, each time it was. */
  const asked = () =>
    locate.calls
      .allArgs()
      .map(([options]) => (options.enableHighAccuracy ? 'exactly' : 'roughly'));

  it('is looked for as soon as the form opens, and is stored with the brew', async () => {
    await openNew();

    expect(asked()).toEqual(['exactly']);
    expect((await form.save()).coordinates).toEqual(PLACE);
    expect(log.errors).toEqual([]);
  });

  it('is not looked for while the user has not switched it on', async () => {
    stored.settings.track_brew_coordinates = false;

    await openNew();

    expect((await form.save()).coordinates).toEqual(NOWHERE);
    expect(asked()).toEqual([]);
  });

  it('is looked for once more, less exactly, when the phone does not find it', async () => {
    locate.and.callFake(({ enableHighAccuracy }) =>
      enableHighAccuracy
        ? Promise.reject(new Error('Timeout expired'))
        : Promise.resolve(FOUND),
    );

    await openNew();

    expect(asked()).toEqual(['exactly', 'roughly']);
    expect((await form.save()).coordinates).toEqual(PLACE);
  });

  it('stays empty where the phone may not tell it, without a word to the user', async () => {
    locate.and.callFake(() =>
      Promise.reject(new Error('User denied Geolocation')),
    );

    await openNew();

    expect((await form.save()).coordinates).toEqual(NOWHERE);
    expect(asked()).toEqual(['exactly', 'roughly']);
    expect(log.errors).toEqual([NOT_FOUND, ONCE_MORE, NOT_FOUND]);
    expect(form.messages).toEqual(BrewForm.told({ isNew: true }));
  });

  it('stays where the brew was made when somebody changes it elsewhere', async () => {
    const madeAt = { ...PLACE, latitude: -33.9 };
    await form.store(withBrew(stored, { coordinates: madeAt }));
    await form.open({ edit: STORED_BREW });

    expect((await form.save()).coordinates).toEqual(madeAt);
    expect(asked()).toEqual([]);
  });
});
