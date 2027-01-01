import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import {
  newInstallationSettings,
  withPatch,
} from '../../settings/settings-rules';
import { DRAFT_FIELDS } from '../brew-draft';
import { filledFields, takenFields } from '../brew-draft-rules';
import {
  BREW_ORDER_FIELDS,
  BrewOrderField,
  readBrewFieldOrder,
  writtenBrewOrder,
} from '../brew-field-order-rules';
import { shownFields } from '../brew-field-rules';
import {
  StoredMethodFields,
  StoredTemplateFields,
  takeOver,
} from '../brew-takeover-rules';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;

/** The switches of one set: those named on, the others off. */
function only(...on: BrewOrderField[]): Record<string, boolean> {
  return Object.fromEntries(
    BREW_ORDER_FIELDS.map((key) => [key, on.includes(key)]),
  );
}

/** The template takes the grind size over, the method its grinder and dose. */
const OF_TEMPLATE: BrewOrderField[] = ['grind_size'];
const OF_METHOD: BrewOrderField[] = ['mill', 'grind_weight'];

interface Case {
  template: boolean;
  own: boolean;
  method: boolean;
}

const CASES: Case[] = [true, false].flatMap((template) =>
  [true, false].flatMap((own) =>
    [true, false].map((method) => ({ template, own, method })),
  ),
);

const named = ({ template, own, method }: Case) =>
  `template ${template ? 'on' : 'off'}, ${own ? 'own fields' : 'as template'}, switch of the method ${method ? 'on' : 'off'}`;

function settingsWith({ template }: Pick<Case, 'template'>): Settings {
  const settings = new Settings();
  settings.manage_parameters.set_last_coffee_brew = template;
  Object.assign(settings.default_last_coffee_parameters, only(...OF_TEMPLATE));
  Object.assign(settings.repeat_coffee_parameters, only(...OF_TEMPLATE));
  return settings;
}

function methodWith(
  { own, method }: Pick<Case, 'own' | 'method'>,
  style = POUR_OVER,
): Preparation {
  const preparation = new Preparation();
  preparation.style_type = style;
  preparation.use_custom_parameters = own;
  preparation.manage_parameters.set_last_coffee_brew = method;
  preparation.repeat_coffee_parameters.repeat_coffee_active = method;
  Object.assign(preparation.default_last_coffee_parameters, only(...OF_METHOD));
  Object.assign(preparation.repeat_coffee_parameters, only(...OF_METHOD));
  return preparation;
}

describe('takeOver', () => {
  // The app that shows "nothing preset" here and fills the brew all the same.
  it('starts a brew by the template also where the own switch of a method is off', () => {
    const takes = takeOver(
      methodWith({ own: true, method: false }),
      settingsWith({ template: true }),
    );

    expect(takes.starts).toBeTrue();
    expect(takes.fresh).toEqual(['grind_size']);
    expect(takes.freshFrom).toBe('template');
    expect(takes.despite).toBe('template');
  });

  for (const each of CASES) {
    it(`says who starts a brew and by whose choice: ${named(each)}`, () => {
      const takes = takeOver(methodWith(each), settingsWith(each));

      expect(takes.starts).toBe(each.template || each.method);
      expect(takes.freshFrom).toBe(
        each.own && each.method ? 'own' : 'template',
      );
      expect(takes.despite).toBe(
        each.own && !each.method && each.template
          ? 'template'
          : !each.own && each.method && !each.template
            ? 'stored'
            : undefined,
      );
      expect(new Set(takes.fresh)).toEqual(
        new Set(
          !takes.starts
            ? []
            : takes.freshFrom === 'own'
              ? OF_METHOD
              : OF_TEMPLATE,
        ),
      );
    });

    it(`says by whose choice a brew is repeated: ${named(each)}`, () => {
      const takes = takeOver(methodWith(each), settingsWith(each));
      const isOwn = each.own && each.method;

      expect(takes.repeatedFrom).toBe(isOwn ? 'own' : 'template');
      expect(new Set(takes.repeated)).toEqual(
        new Set(isOwn ? OF_METHOD : OF_TEMPLATE),
      );
    });

    it(`names what the form of a brew fills: ${named(each)}`, () => {
      for (const style of [POUR_OVER, ESPRESSO]) {
        const settings = settingsWith(each);
        const preparation = methodWith(each, style);
        for (const set of [settings, preparation]) {
          Object.assign(
            set.default_last_coffee_parameters,
            only(...BREW_ORDER_FIELDS),
          );
          Object.assign(
            set.repeat_coffee_parameters,
            only(...BREW_ORDER_FIELDS),
          );
        }
        const shown: string[] = shownFields(settings, preparation);
        const seen = (field: string) =>
          field !== 'method_of_preparation' && shown.includes(field);
        const takes = takeOver(preparation, settings);

        expect(new Set<string>(takes.fresh)).toEqual(
          new Set(
            DRAFT_FIELDS.filter(
              filledFields('new', preparation, settings),
            ).filter(seen),
          ),
        );
        expect(new Set<string>(takes.repeated)).toEqual(
          new Set(
            DRAFT_FIELDS.filter(
              takenFields('repeat', preparation, settings),
            ).filter(seen),
          ),
        );
      }
    });
  }

  it('follows the order of the fields: the own one, else that of the template', () => {
    const settings = settingsWith({ template: true });
    const all = only(...BREW_ORDER_FIELDS);
    Object.assign(settings.default_last_coffee_parameters, all);
    Object.assign(settings.repeat_coffee_parameters, all);
    Object.assign(
      settings.brew_order,
      writtenBrewOrder(['rating', 'grind_size']),
    );
    const own = methodWith({ own: true, method: false });
    Object.assign(own.brew_order, writtenBrewOrder(['note', 'brew_time']));
    const following = methodWith({ own: false, method: false });

    for (const [method, order] of [
      [own, own.brew_order],
      [following, settings.brew_order],
      [undefined, settings.brew_order],
    ] as const) {
      const { fresh, repeated } = takeOver(method, settings);
      const inOrder = readBrewFieldOrder(order);

      expect(fresh.length).toBeGreaterThan(5);
      expect(fresh).toEqual(inOrder.filter((key) => fresh.includes(key)));
      expect(repeated).toEqual(inOrder.filter((key) => repeated.includes(key)));
    }
  });

  it('takes nothing that is out of the form', () => {
    const settings = settingsWith({ template: true });
    settings.manage_parameters.grind_size = false;

    const { inForm, fresh, repeated } = takeOver(undefined, settings);

    expect(inForm).not.toContain('grind_size');
    expect(fresh).toEqual([]);
    expect(repeated).toEqual([]);
  });

  it('leaves out the water of an espresso, which a brew hands on unseen', () => {
    const settings = settingsWith({ template: true });
    settings.default_last_coffee_parameters.brew_quantity = true;
    const has = (style: PREPARATION_STYLE_TYPE) => {
      const takes = takeOver(
        methodWith({ own: false, method: false }, style),
        settings,
      );
      return [takes.inForm, takes.fresh].map((fields) =>
        fields.includes('brew_quantity'),
      );
    };

    expect(has(ESPRESSO)).toEqual([false, false]);
    expect(has(POUR_OVER)).toEqual([true, true]);
  });

  it('has the first drip of a filter only with own fields', () => {
    const settings = settingsWith({ template: true });
    settings.default_last_coffee_parameters.coffee_first_drip_time = true;
    const has = (own: boolean) => {
      const takes = takeOver(methodWith({ own, method: false }), settings);
      return [takes.inForm, takes.fresh].map((fields) =>
        fields.includes('coffee_first_drip_time'),
      );
    };

    expect(has(false)).toEqual([false, false]);
    expect(has(true)).toEqual([true, true]);
  });

  describe('counts for the template, a filter and an espresso that follow it', () => {
    const counts = (settings: StoredTemplateFields) =>
      [
        undefined,
        methodWith({ own: false, method: false }),
        methodWith({ own: false, method: false }, ESPRESSO),
      ].map((method) => {
        const { inForm, fresh } = takeOver(method, settings);
        return [inForm.length, fresh.length];
      });

    it('the fields as delivered, with prefilling switched on', () => {
      const settings = new Settings();
      settings.manage_parameters.set_last_coffee_brew = true;

      expect(counts(settings)).toEqual([
        [14, 10],
        [13, 9],
        [13, 9],
      ]);
    });

    it('the fields of a new installation', () => {
      const settings = withPatch<StoredTemplateFields>(
        new Settings(),
        newInstallationSettings(),
      );

      expect(counts(settings as StoredTemplateFields)).toEqual([
        [14, 6],
        [13, 6],
        [13, 5],
      ]);
    });
  });

  it('takes nothing where old data lack the sets or hold null', () => {
    const { brew_order, manage_parameters, ...rest } = new Settings();
    for (const nothing of [undefined, null]) {
      const none = {
        manage_parameters: nothing,
        default_last_coffee_parameters: nothing,
        repeat_coffee_parameters: nothing,
        brew_order: nothing,
      } as unknown as StoredTemplateFields;
      const method = {
        ...none,
        use_custom_parameters: true,
        style_type: undefined,
      } as StoredMethodFields;

      for (const takes of [
        takeOver(undefined, none),
        takeOver(method, none),
        takeOver(method, {
          ...rest,
          brew_order,
          manage_parameters,
          default_last_coffee_parameters: nothing,
          repeat_coffee_parameters: nothing,
        }),
      ]) {
        expect(takes.starts).toBeFalse();
        expect(takes.fresh).toEqual([]);
        expect(takes.repeated).toEqual([]);
      }
    }
  });

  it('keeps what the choice has on of a field that is out of the form', () => {
    const settings = settingsWith({ template: true });
    settings.manage_parameters.grind_size = false;
    const { fresh, chosen } = takeOver(undefined, settings);

    expect(fresh).toEqual([]);
    expect([...chosen.fresh]).toEqual(OF_TEMPLATE);
    expect([...chosen.repeated]).toEqual(OF_TEMPLATE);
  });

  for (const each of CASES) {
    it(`says which choice the page of a method cannot change: ${named(each)}`, () => {
      const { fixed } = takeOver(methodWith(each), settingsWith(each));

      expect(fixed.fresh).toBe(
        each.own
          ? each.template && !each.method
          : !each.template && each.method,
      );
      expect(fixed.repeated).toBe(each.own && !each.method);
    });
  }

  it('changes nothing that is stored', () => {
    const settings = settingsWith({ template: true });
    const method = methodWith({ own: true, method: false });
    const before = JSON.stringify([settings, method]);

    takeOver(method, settings);

    expect(JSON.stringify([settings, method])).toBe(before);
  });
});
