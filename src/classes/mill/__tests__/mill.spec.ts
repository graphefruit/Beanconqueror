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

  it('gives an older grinder no events, model or scale of its own', () => {
    const mill = new Mill();
    mill.initializeByObject({ name: 'Old' } as IMill);

    expect(mill.events).toEqual([]);
    expect(JSON.parse(JSON.stringify(mill))).toEqual({
      name: 'Old',
      note: '',
      config: jasmine.any(Object),
      finished: false,
      attachments: [],
      has_adjustable_speed: true,
      has_timer: true,
      events: [],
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
      events: [{ id: 'e1', kind: 'burrs', at: 1_700_000_000, note: 'new' }],
      bluetooth: false,
      from_a_newer_app: { kept: true },
    };
    const mill = new Mill();
    mill.initializeByObject(JSON.parse(JSON.stringify(stored)) as IMill);

    expect(JSON.parse(JSON.stringify(mill))).toEqual(stored);
  });
});
