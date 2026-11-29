import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { ingestBean } from '../../beans/bean.store';
import { ingestMill } from '../../mills/mill.store';
import { ingestPreparation } from '../../preparations/preparation.store';
import { baristaPreselection, connectionAnnouncement } from '../barista-rules';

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
