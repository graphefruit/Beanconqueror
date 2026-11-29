import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import {
  BARISTA_MODE,
  baristaModeEntry,
  countLine,
  hubSections,
  sectionSwitch,
} from '../profile-hub-rules';

const entry = (finished = false) => ({ finished });
const method = (type: PREPARATION_TYPES, finished = false) => ({
  type,
  finished,
});

describe('profile hub rules', () => {
  it('counts only active entries, with no line when there are none', () => {
    expect(countLine('PROFILE_MILLS', [])).toBeUndefined();
    expect(countLine('PROFILE_MILLS', [entry(true)])).toBeUndefined();
    expect(countLine('PROFILE_MILLS', [entry(), entry(true)])).toEqual({
      key: 'PROFILE_MILLS_COUNT_ONE',
      params: { count: 1 },
    });
    expect(countLine('PROFILE_WATERS', [entry(), entry(), entry()])).toEqual({
      key: 'PROFILE_WATERS_COUNT_OTHER',
      params: { count: 3 },
    });
  });

  it('lists the barista mode only for an active Sanremo YOU method', () => {
    expect(baristaModeEntry([])).toBeUndefined();
    expect(
      baristaModeEntry([
        method(PREPARATION_TYPES.V60),
        method(PREPARATION_TYPES.SANREMO_YOU, true),
      ]),
    ).toBeUndefined();
    expect(baristaModeEntry([method(PREPARATION_TYPES.SANREMO_YOU)])).toBe(
      BARISTA_MODE,
    );
  });

  it('puts graphs and roasting, while switched on, between the fixed sections and their switches', () => {
    const links = (graphs: boolean, roasting: boolean) =>
      hubSections({
        show_graph_section: graphs,
        show_roasting_section: roasting,
      }).map((section) => section.link);
    const fixed = [
      '/home/profile/statistic',
      '/home/profile/brew-parameter',
      '/home/profile/bean-parameter',
      '/helper',
    ];

    expect(links(false, false)).toEqual([...fixed, '/home/profile/sections']);
    expect(links(true, true)).toEqual([
      ...fixed,
      '/home/profile/graph',
      '/roasting-section',
      '/home/profile/sections',
    ]);
    expect(links(false, true)).toEqual([
      ...fixed,
      '/roasting-section',
      '/home/profile/sections',
    ]);
  });

  it('records the water in the brew parameters only when water is switched on', () => {
    expect(sectionSwitch('show_water_section', true)).toEqual({
      show_water_section: true,
      manage_parameters: { water: true },
    });
    expect(sectionSwitch('show_water_section', false)).toEqual({
      show_water_section: false,
    });
    expect(sectionSwitch('show_graph_section', true)).toEqual({
      show_graph_section: true,
    });
  });
});
