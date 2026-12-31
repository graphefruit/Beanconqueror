import { IMill } from '../../../interfaces/mill/iMill';
import { Mill } from '../mill';

describe('Mill', () => {
  it('should create with default values', () => {
    // Arrange & Act
    const mill = new Mill();

    // Assert
    expect(mill.has_adjustable_speed).toBe(true);
    expect(mill.has_timer).toBe(true);
  });

  it('should initialize from object with new properties', () => {
    // Arrange
    const mill = new Mill();

    // Act
    mill.initializeByObject({
      name: 'Test',
      note: '',
      finished: false,
      config: { uuid: '123', unix_timestamp: 0 },
      attachments: [],
      has_adjustable_speed: false,
      has_timer: false,
    } as IMill);

    // Assert
    expect(mill.has_adjustable_speed).toBe(false);
    expect(mill.has_timer).toBe(false);
  });

  it('should keep defaults when initialized from legacy object without new properties', () => {
    // Arrange
    const mill = new Mill();
    const legacyData = {
      name: 'Old Grinder',
      note: '',
      finished: false,
      config: { uuid: '456', unix_timestamp: 0 },
      attachments: [],
    };

    // Act
    mill.initializeByObject(legacyData as any);

    // Assert
    expect(mill.name).toBe('Old Grinder');
    expect(mill.has_adjustable_speed).toBe(true);
    expect(mill.has_timer).toBe(true);
  });

  it('gives an older grinder no model, scale or bean feed of its own', () => {
    const mill = new Mill();
    mill.initializeByObject({ name: 'Old' } as IMill);

    expect(mill.has_adjustable_feed).toBeUndefined();
    expect(JSON.parse(JSON.stringify(mill))).toEqual({
      name: 'Old',
      note: '',
      config: jasmine.any(Object),
      finished: false,
      attachments: [],
      has_adjustable_speed: true,
      has_timer: true,
    });
  });

  it('keeps the new fields and fields it does not know through a save', () => {
    const stored = {
      name: 'C40',
      note: '',
      finished: false,
      config: { uuid: 'c40', unix_timestamp: 1 },
      attachments: [],
      has_adjustable_speed: false,
      has_timer: false,
      model: 'comandante-c40',
      grind_scale: { kind: 'clicks', step: 1, min: 0, max: 40, rc: true },
      speed_range: { min: 300, max: 1500, step: 50 },
      has_adjustable_feed: true,
      bluetooth: false,
      from_a_newer_app: { kept: true },
    };
    const mill = new Mill();
    mill.initializeByObject(JSON.parse(JSON.stringify(stored)) as IMill);

    expect(JSON.parse(JSON.stringify(mill))).toEqual(stored);
  });
});

describe('Mill stored by older versions with null or numbers for text', () => {
  it('reads them as text, null as the empty default, and keeps the entry', () => {
    const stored = {
      ...JSON.parse(JSON.stringify(new Mill())),
      name: 1905,
      note: null,
      has_timer: false,
    };
    const mill = new Mill();

    mill.initializeByObject(stored as IMill);

    expect(mill.name).toBe('1905');
    expect(mill.note).toBe('');
    expect(mill.has_timer).toBeFalse();
    expect(stored.name).toBe(1905);
    expect(stored.note).toBeNull();
  });
});

describe('Mill with an archive mark that is no yes or no', () => {
  function finished(mark: unknown): boolean {
    const mill = new Mill();
    mill.initializeByObject({ finished: mark } as unknown as IMill);
    return mill.finished;
  }

  it('is current; only a real yes archives it', () => {
    for (const mark of ['x', 'true', 1, null]) {
      expect(finished(mark)).withContext(String(mark)).toBeFalse();
    }
    expect(finished(true)).toBeTrue();
  });
});
