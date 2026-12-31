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
