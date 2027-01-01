import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import {
  fieldsOverview,
  methodCardFill,
  methodFieldCounts,
  templateForLine,
} from '../fields-overview-rules';
import { storedPreparation } from './preparation-fixtures';

const own = (uuid: string, name: string) =>
  storedPreparation(uuid, { name, use_custom_parameters: true });
const template = (uuid: string, name: string) =>
  storedPreparation(uuid, {
    name,
    type: PREPARATION_TYPES.V60,
    use_custom_parameters: false,
  });

describe('fieldsOverview', () => {
  const names = (
    preparations: Parameters<typeof fieldsOverview>[0],
    language = 'de',
  ) => {
    const { following, own: withOwn } = fieldsOverview(preparations, language);
    return [following, withOwn].map((methods) =>
      methods.map((method) => method.name),
    );
  };

  it('lists the current methods by name: those that follow the template, those with own fields', () => {
    expect(
      names([
        own('v', 'V60 02'),
        template('c', 'Chemex'),
        template('a', 'AeroPress'),
        own('e', 'Espresso'),
      ]),
    ).toEqual([
      ['AeroPress', 'Chemex'],
      ['Espresso', 'V60 02'],
    ]);
  });

  it('lists the methods in Traditional Chinese, whose key is no language tag', () => {
    expect(
      names([template('v', 'V60'), template('a', 'AeroPress')], 'zh_TW'),
    ).toEqual([['AeroPress', 'V60'], []]);
  });

  it('leaves out archived methods', () => {
    const archived = template('x', 'Old press');
    archived.finished = true;

    expect(names([archived, own('v', 'V60')])).toEqual([[], ['V60']]);
  });
});

describe('methodFieldCounts', () => {
  const switchOn = (sets: { manage_parameters: object }) =>
    Object.assign(sets.manage_parameters, { set_last_coffee_brew: true });

  it('counts nothing prefilled while nobody switches it on', () => {
    expect(methodFieldCounts(template('a', 'A'), new Settings())).toEqual({
      inForm: 13,
      prefilled: 0,
      byTemplate: false,
    });
  });

  it('is by the template only for own fields that leave it to that one', () => {
    const settings = new Settings();
    switchOn(settings);
    const mine = own('m', 'Mine');
    switchOn(mine);

    expect(methodFieldCounts(template('a', 'A'), settings)).toEqual({
      inForm: 13,
      prefilled: 9,
      byTemplate: false,
    });
    expect(methodFieldCounts(mine, settings).byTemplate).toBeFalse();
    const left = methodFieldCounts(own('v', 'V60'), settings);
    expect(left.byTemplate).toBeTrue();
    expect(left.prefilled).toBeGreaterThan(0);
  });

  it('reads the prefilling still switched on in stored fields that are not used as no choice of the template', () => {
    const stored = template('s', 'S');
    switchOn(stored);

    const counts = methodFieldCounts(stored, new Settings());
    expect(counts.prefilled).toBeGreaterThan(0);
    expect(counts.byTemplate).toBeFalse();
  });
});

describe('methodCardFill', () => {
  it('counts standard of an espresso with its beverage, which compact holds in place of the water', () => {
    const settings = new Settings();
    const espresso = template('e', 'Espresso');
    espresso.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
    for (const key of Object.keys(settings.visible_list_view_parameters)) {
      Object.assign(settings.visible_list_view_parameters, {
        [key]: ['rating', 'brew_quantity', 'brew_beverage_quantity'].includes(
          key,
        ),
      });
    }

    expect(methodCardFill(template('v', 'V60'), settings)).toEqual({
      count: 2,
      max: 6,
    });
    expect(methodCardFill(espresso, settings)).toEqual({ count: 1, max: 6 });
  });
});

describe('templateForLine', () => {
  it('names up to two methods and counts three and more', () => {
    expect(templateForLine([])).toEqual({ kind: 'none' });
    expect(templateForLine(['V60'])).toEqual({
      kind: 'names',
      names: ['V60'],
    });
    expect(templateForLine(['V60', 'Chemex'])).toEqual({
      kind: 'names',
      names: ['V60', 'Chemex'],
    });
    expect(templateForLine(['V60', 'Chemex', 'Kalita'])).toEqual({
      kind: 'count',
      count: 3,
    });
  });
});
