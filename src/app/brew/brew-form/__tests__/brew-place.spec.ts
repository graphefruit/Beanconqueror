import { TestBed } from '@angular/core/testing';

import { Geolocation, type Position } from '@capacitor/geolocation';
import { GeolocationWeb } from '@capacitor/geolocation/dist/esm/web';

import type { IBrew } from '../../../../interfaces/brew/iBrew';
import { UILog } from '../../../../services/uiLog';
import {
  brewAt,
  kitchen,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { createMockUILog } from '../../../../test-utils/mock-services';
import { BrewDuties } from '../brew-duties';
import { BrewNewPage } from '../brew-new.page';
import { BrewStoredPage } from '../brew-stored.page';
import { OpenedForm } from './opened-form';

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

describe('the place of a brew in its form', () => {
  let form: OpenedForm<BrewNewPage | BrewStoredPage>;
  /** The phone looks for its place. */
  let locate: jasmine.Spy<GeolocationWeb['getCurrentPosition']>;
  let log: ReturnType<typeof createMockUILog>;

  beforeEach(async () => {
    runFramesAtOnce();
    locate = spyOn(GeolocationWeb.prototype, 'getCurrentPosition');
    locate.and.resolveTo(FOUND);
    // The plugin loads with its first call.
    await Geolocation.getCurrentPosition();
    locate.calls.reset();
    log = createMockUILog();
    TestBed.overrideProvider(UILog, { useValue: log });
  });

  afterEach(() => form.close());

  const kitchenThatAsks = (isAsked = true) => {
    const stored = kitchen();
    const settings = { ...stored.settings, track_brew_coordinates: isAsked };
    return { ...stored, settings };
  };
  /** Until what the phone has answered, twice at most, lies in the brew. */
  const answered = async () => {
    for (let i = 0; i < 10; i++) {
      await new Promise((resolve) => setTimeout(resolve));
      await form.drawn();
    }
  };
  const openNew = async (stored = kitchenThatAsks()) => {
    form = new OpenedForm(BrewNewPage, {}, stored);
    await form.filled();
    await answered();
  };

  const place = () => form.brew.asBrew().coordinates;
  /** How exactly the phone was asked for its place, each time it was. */
  const asked = () =>
    locate.calls
      .allArgs()
      .map(([options]) => (options.enableHighAccuracy ? 'exactly' : 'roughly'));

  it('is looked for as soon as the form is there, and goes with the brew', async () => {
    await openNew();

    expect(asked()).toEqual(['exactly']);
    expect(place()).toEqual(PLACE);
    expect(log.errors).toEqual([]);
  });

  it('is nothing that somebody has begun', async () => {
    await openNew();

    expect(form.brew.isBegun()).toBeFalse();
  });

  it('is not looked for while the user has not switched it on', async () => {
    await openNew(kitchenThatAsks(false));

    expect(place()).toEqual(NOWHERE);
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
    expect(place()).toEqual(PLACE);
  });

  it('stays empty where the phone may not tell it, without a word to the user', async () => {
    locate.and.callFake(() =>
      Promise.reject(new Error('User denied Geolocation')),
    );

    await openNew();

    expect(place()).toEqual(NOWHERE);
    expect(asked()).toEqual(['exactly', 'roughly']);
    expect(log.errors).toEqual([NOT_FOUND, ONCE_MORE, NOT_FOUND]);
    expect(form.messages.texts).toEqual([]);
  });

  it('is not looked for again once the form has closed', async () => {
    locate.and.callFake(() => {
      form.close();
      return Promise.reject(new Error('Timeout expired'));
    });

    await openNew();

    expect(asked()).toEqual(['exactly']);
  });

  it('stays where the brew was made when somebody changes it elsewhere', async () => {
    const madeAt = { ...PLACE, latitude: -33.9 };
    const stored = {
      ...brewAt(50, {}),
      coordinates: madeAt,
    } as unknown as IBrew;
    form = new OpenedForm(
      BrewStoredPage,
      { brew: stored },
      { ...kitchenThatAsks(), brews: [{ ...stored }] },
    );
    await form.filled();
    await answered();

    expect(place()).toEqual(madeAt);
    expect(asked()).toEqual([]);
  });

  it('is that of a brew as well which is begun anew in the same form', async () => {
    await openNew();
    const { uuid } = form.brew.entry();

    void form.get(BrewDuties).beginAnew();
    await answered();

    expect(form.brew.entry().uuid).not.toBe(uuid);
    expect(place()).toEqual(PLACE);
    expect(asked()).toEqual(['exactly']);
  });
});
