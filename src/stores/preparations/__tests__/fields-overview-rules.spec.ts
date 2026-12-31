import { Settings } from '../../../classes/settings/settings';
import { fieldsOverview, templateForLine } from '../fields-overview-rules';
import { storedPreparation } from './preparation-fixtures';

describe('fieldsOverview', () => {
  const own = (uuid: string, name: string) =>
    storedPreparation(uuid, { name, use_custom_parameters: true });
  const template = (uuid: string, name: string) =>
    storedPreparation(uuid, { name, use_custom_parameters: false });

  it('lists the current methods by name, each with its own fields counted', () => {
    const overview = fieldsOverview(
      [own('v', 'V60 02'), template('a', 'AeroPress'), own('e', 'Espresso')],
      new Settings(),
      'de',
    );

    expect(overview.methods.map((method) => method.uuid)).toEqual([
      'a',
      'e',
      'v',
    ]);
    expect(overview.methods[0].fields).toBeUndefined();
    expect(overview.methods[2].fields?.total).toBe(25);
    expect(overview.methods[2].fields?.inForm).toBeGreaterThan(0);
  });

  it('counts what the template hands to a method with own fields', () => {
    const settings = new Settings();
    settings.manage_parameters.set_last_coffee_brew = true;

    const { methods } = fieldsOverview([own('v', 'V60')], settings, 'de');

    expect(methods[0].fields.prefilled).toContain('grind_size');
  });

  it('names the methods that follow the template', () => {
    const overview = fieldsOverview(
      [template('c', 'Chemex'), own('v', 'V60'), template('a', 'AeroPress')],
      new Settings(),
      'de',
    );

    expect(overview.templateFor).toEqual(['AeroPress', 'Chemex']);
  });

  it('lists the methods in Traditional Chinese, whose key is no language tag', () => {
    const overview = fieldsOverview(
      [template('v', 'V60'), template('a', 'AeroPress')],
      new Settings(),
      'zh_TW',
    );

    expect(overview.templateFor).toEqual(['AeroPress', 'V60']);
  });

  it('leaves out archived methods, also from those of the template', () => {
    const archived = template('x', 'Old press');
    archived.finished = true;

    const overview = fieldsOverview(
      [archived, own('v', 'V60')],
      new Settings(),
      'de',
    );

    expect(overview.methods.map((method) => method.uuid)).toEqual(['v']);
    expect(overview.templateFor).toEqual([]);
  });

  it('has nothing without methods', () => {
    expect(fieldsOverview([], new Settings(), 'de')).toEqual({
      methods: [],
      templateFor: [],
    });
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
