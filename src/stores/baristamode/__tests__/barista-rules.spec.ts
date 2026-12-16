import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { STARTUP_VIEW_ENUM } from '../../../enums/settings/startupView';
import { ingestBean } from '../../beans/bean.store';
import { ingestMill } from '../../mills/mill.store';
import { ingestPreparation } from '../../preparations/preparation.store';
import {
  baristaPreselection,
  connectionAnnouncement,
  StartupTarget,
  startupTarget,
  startupViewOptions,
} from '../barista-rules';

const bean = (uuid: string, name: string, finished = false) =>
  ingestBean(JSON.stringify({ config: { uuid }, name, finished }));

const mill = (uuid: string, name: string, finished = false) =>
  ingestMill(JSON.stringify({ config: { uuid }, name, finished }));

const machine = (
  uuid: string,
  {
    type = PREPARATION_TYPES.SANREMO_YOU,
    device = PreparationDeviceType.SANREMO_YOU,
    finished = false,
  } = {},
) =>
  ingestPreparation(
    JSON.stringify({
      config: { uuid },
      name: uuid,
      type,
      finished,
      connectedPreparationDevice: { type: device },
    }),
  );

describe('baristaPreselection', () => {
  it('starts with the first open bean and grinder by name and the first connected Sanremo YOU', () => {
    expect(
      baristaPreselection(
        [bean('b', 'Kenya'), bean('a', 'Brazil', true), bean('c', 'Ethiopia')],
        [
          machine('archived', { finished: true }),
          machine('unconnected', { device: PreparationDeviceType.NONE }),
          machine('other', {
            type: PREPARATION_TYPES.METICULOUS,
            device: PreparationDeviceType.METICULOUS,
          }),
          machine('first'),
          machine('second'),
        ],
        [mill('z', 'Zeta'), mill('y', 'Alpha', true), mill('x', 'Niche')],
      ),
    ).toEqual({ bean: 'c', preparation: 'first', mill: 'x' });
  });

  it('starts with the method it was opened from when its Sanremo YOU is connected', () => {
    const preparations = [
      machine('first'),
      machine('espresso', { type: PREPARATION_TYPES.PORTAFILTER }),
      machine('archived', { finished: true }),
      machine('unconnected', { device: PreparationDeviceType.NONE }),
    ];
    const chosen = (uuid: string) =>
      baristaPreselection([], preparations, [], uuid).preparation;

    expect(chosen('espresso')).toBe('espresso');
    expect(chosen('archived')).toBe('first');
    expect(chosen('unconnected')).toBe('first');
    expect(chosen('gone')).toBe('first');
  });

  it('leaves out what has no open entry', () => {
    expect(
      baristaPreselection(
        [bean('a', 'Brazil', true)],
        [machine('unconnected', { device: PreparationDeviceType.NONE })],
        [],
      ),
    ).toEqual({ bean: undefined, preparation: undefined, mill: undefined });
  });
});

describe('connectionAnnouncement', () => {
  it('announces nothing for the first reading or while nothing changes', () => {
    expect(connectionAnnouncement(undefined, true)).toBeUndefined();
    expect(connectionAnnouncement(undefined, false)).toBeUndefined();
    expect(connectionAnnouncement(true, true)).toBeUndefined();
    expect(connectionAnnouncement(false, false)).toBeUndefined();
  });

  it('announces a lost and a restored connection', () => {
    expect(connectionAnnouncement(true, false)).toBe('DISCONNECTED');
    expect(connectionAnnouncement(false, true)).toBe('CONNECTED');
  });
});

describe('startupTarget', () => {
  it('opens the machine of the first open Sanremo YOU with a connection', () => {
    expect(
      startupTarget(STARTUP_VIEW_ENUM.SANREMO_YOU, [
        machine('archived', { finished: true }),
        machine('unconnected', { device: PreparationDeviceType.NONE }),
        machine('first'),
        machine('second'),
      ]),
    ).toEqual({ view: STARTUP_VIEW_ENUM.SANREMO_YOU, preparation: 'first' });
  });

  it('opens the machine of any kind of method with a Sanremo YOU connected', () => {
    expect(
      startupTarget(STARTUP_VIEW_ENUM.SANREMO_YOU, [
        machine('portafilter', { type: PREPARATION_TYPES.PORTAFILTER }),
      ]),
    ).toEqual({
      view: STARTUP_VIEW_ENUM.SANREMO_YOU,
      preparation: 'portafilter',
    });
  });

  it('opens Home while no Sanremo YOU has a connection', () => {
    expect(
      startupTarget(STARTUP_VIEW_ENUM.SANREMO_YOU, [
        machine('unconnected', { device: PreparationDeviceType.NONE }),
        machine('meticulous', {
          type: PREPARATION_TYPES.METICULOUS,
          device: PreparationDeviceType.METICULOUS,
        }),
      ]),
    ).toEqual({ view: STARTUP_VIEW_ENUM.HOME_PAGE });
  });

  const plainViews = [
    STARTUP_VIEW_ENUM.HOME_PAGE,
    STARTUP_VIEW_ENUM.BREW_PAGE,
    STARTUP_VIEW_ENUM.ADD_BREW,
    STARTUP_VIEW_ENUM.BEANS_PAGE,
  ] as const;
  for (const view of plainViews) {
    it(`keeps the view ${view}`, () => {
      const target: StartupTarget = { view };
      expect(startupTarget(view, [machine('first')])).toEqual(target);
    });
  }
});

describe('startupViewOptions', () => {
  const values = (options: readonly { value: STARTUP_VIEW_ENUM }[]) =>
    options.map((option) => option.value);

  it('offers the Sanremo YOU while one has a connection, saying what opens', () => {
    const options = startupViewOptions(
      [machine('first')],
      STARTUP_VIEW_ENUM.HOME_PAGE,
    );
    expect(values(options)).toEqual([
      STARTUP_VIEW_ENUM.HOME_PAGE,
      STARTUP_VIEW_ENUM.BREW_PAGE,
      STARTUP_VIEW_ENUM.ADD_BREW,
      STARTUP_VIEW_ENUM.BEANS_PAGE,
      STARTUP_VIEW_ENUM.SANREMO_YOU,
    ]);
    expect(options[4]).toEqual({
      value: STARTUP_VIEW_ENUM.SANREMO_YOU,
      label: 'PREPARATION_DEVICE.TYPE.SANREMO_YOU',
      hint: 'PROFILE_HUB.START_SANREMO_YOU_CONNECTED',
    });
  });

  it('leaves the Sanremo YOU out without a connected one', () => {
    expect(
      values(startupViewOptions([], STARTUP_VIEW_ENUM.BEANS_PAGE)),
    ).not.toContain(STARTUP_VIEW_ENUM.SANREMO_YOU);
  });

  it('keeps a chosen Sanremo YOU without a connection, saying that Home opens', () => {
    const options = startupViewOptions([], STARTUP_VIEW_ENUM.SANREMO_YOU);
    expect(options.at(-1)).toEqual({
      value: STARTUP_VIEW_ENUM.SANREMO_YOU,
      label: 'PREPARATION_DEVICE.TYPE.SANREMO_YOU',
      hint: 'PROFILE_HUB.START_SANREMO_YOU_DISCONNECTED',
    });
  });
});
