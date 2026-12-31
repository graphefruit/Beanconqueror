import { ISettings } from '../../../interfaces/settings/iSettings';
import { Settings } from '../settings';

describe('Settings - archive of the roasting machines', () => {
  const read = (stored: Partial<ISettings>) => {
    const settings = new Settings();
    settings.initializeByObject(stored as ISettings);
    return settings.show_archived_roasting_machines;
  };

  it('shows the archive by default', () => {
    expect(new Settings().show_archived_roasting_machines).toBeTrue();
  });

  it('follows the grinders when stored before it had a setting of its own', () => {
    expect(read({ show_archived_mills: false })).toBeFalse();
    expect(read({ show_archived_mills: true })).toBeTrue();
    expect(read({})).toBeTrue();
  });

  it('keeps its own setting once stored', () => {
    expect(
      read({
        show_archived_mills: false,
        show_archived_roasting_machines: true,
      }),
    ).toBeTrue();
    expect(
      read({
        show_archived_mills: true,
        show_archived_roasting_machines: false,
      }),
    ).toBeFalse();
  });
});

describe('Settings - archive of the waters', () => {
  const read = (stored: Partial<ISettings>) => {
    const settings = new Settings();
    settings.initializeByObject(stored as ISettings);
    return settings.show_archived_waters;
  };

  it('shows the archive unless it was switched off', () => {
    expect(read({})).toBeTrue();
    expect(read({ show_archived_waters: true })).toBeTrue();
    expect(read({ show_archived_waters: false })).toBeFalse();
  });
});

describe('Settings - declined suggestions to join bags', () => {
  const read = (declined?: unknown, settings = new Settings()) => {
    settings.initializeByObject({
      bean_pack_suggestions_declined: declined,
    } as ISettings);
    return settings.bean_pack_suggestions_declined;
  };

  it('has none by default', () => {
    expect(new Settings().bean_pack_suggestions_declined).toEqual([]);
    expect(read()).toEqual([]);
  });

  it('keeps the texts of a stored list and drops all else', () => {
    expect(read(['name:kenya', 5, null, 'bag:one'])).toEqual([
      'name:kenya',
      'bag:one',
    ]);
    expect(read(null)).toEqual([]);
    expect(read('name:kenya')).toEqual([]);
  });

  it('does not keep those of the settings read before', () => {
    const settings = new Settings();
    read(['name:kenya'], settings);
    settings.initializeByObject({} as ISettings);

    expect(settings.bean_pack_suggestions_declined).toEqual([]);
  });
});

describe('Settings - shared accessories', () => {
  const read = (stored: object, settings = new Settings()) => {
    settings.initializeByObject(stored as ISettings);
    return settings;
  };

  it('has the section off and no declined suggestions by default', () => {
    for (const settings of [new Settings(), read({})]) {
      expect(settings.show_accessory_section).toBeFalse();
      expect(settings.accessory_suggestions_declined).toEqual([]);
    }
    expect(
      read({ show_accessory_section: true }).show_accessory_section,
    ).toBeTrue();
  });

  it('keeps the texts of the stored declined suggestions and drops all else', () => {
    const declined = (accessory_suggestions_declined: unknown) =>
      read({ accessory_suggestions_declined }).accessory_suggestions_declined;

    expect(declined(['basket', 5, null, 'tamper'])).toEqual([
      'basket',
      'tamper',
    ]);
    expect(declined(null)).toEqual([]);
    expect(declined('basket')).toEqual([]);
  });

  it('does not keep the declined suggestions of the settings read before', () => {
    const settings = read({ accessory_suggestions_declined: ['basket'] });

    expect(read({}, settings).accessory_suggestions_declined).toEqual([]);
  });
});
