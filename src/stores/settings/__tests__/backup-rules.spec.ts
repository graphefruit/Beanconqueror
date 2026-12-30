import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { Settings } from '../../../classes/settings/settings';
import {
  IncompleteExportError,
  NotABackupError,
} from '../../../services/backup-format-rules';
import {
  backupToImport,
  brewsStoppedByWeight,
  hasMachine,
  importKind,
  zipRefusal,
} from '../backup-rules';

describe('backup rules', () => {
  describe('backupToImport', () => {
    const current = { brew_rating: 10, bean_rating: 8 };
    const fresh = () => {
      const settings = new Settings();
      settings.brew_rating = 10;
      settings.bean_rating = 8;
      return settings;
    };

    it('fills in the lists the file lacks and keeps the others', () => {
      const brews = [{ a: 1 }];
      const content = backupToImport(
        { SETTINGS: [{}], BREWS: brews },
        ['BEANS', 'BREWS'],
        current,
      );

      expect(content.BEANS).toEqual([]);
      expect(content.BREWS).toBe(brews);
    });

    it('gives the settings the empty filters for the current highest ratings', () => {
      const content = backupToImport(
        {
          SETTINGS: [
            {
              language: 'de',
              brew_filter: { OPEN: { mill: ['gone'] }, OLD_KEY: {} },
              bean_filter: { OPEN: { favourite: true }, FROZEN: {} },
            },
          ],
        },
        [],
        current,
      );

      const [settings] = content.SETTINGS as Record<string, unknown>[];
      expect(settings.language).toBe('de');
      expect(settings.brew_filter).toEqual({
        ARCHIVED: fresh().GET_BREW_FILTER(),
        OPEN: fresh().GET_BREW_FILTER(),
      });
      expect(settings.bean_filter).toEqual({
        OPEN: fresh().GET_BEAN_FILTER(),
        ARCHIVED: fresh().GET_BEAN_FILTER(),
      });
      // Each view gets a filter of its own.
      const filters = settings.brew_filter as Record<string, object>;
      expect(filters.OPEN).not.toBe(filters.ARCHIVED);
    });

    it('takes the view as text and keeps an order of the brew fields in the current structure', () => {
      const order = { before: { grind_size: 2 }, while: {}, after: {} };

      const [settings] = backupToImport(
        { SETTINGS: [{ brew_view: 1, brew_order: order }] },
        [],
        current,
      ).SETTINGS as Record<string, unknown>[];

      expect(settings.brew_view).toBe('1');
      expect(settings.brew_order).toEqual(order);
    });

    for (const [name, order] of [
      ['no order', undefined],
      ['an order in the old structure', { grind_size: 1, grind_weight: 2 }],
    ] as const) {
      it(`gives settings with ${name} of the brew fields the one of this version`, () => {
        const [settings] = backupToImport(
          { SETTINGS: [{ brew_order: order }] },
          [],
          current,
        ).SETTINGS as Record<string, unknown>[];

        expect(settings.brew_order).toEqual(
          structuredClone(new Settings().brew_order),
        );
      });
    }

    it('keeps the flat list of the brew fields only as a list of texts', () => {
      const parts = { before: { grind_size: 2 }, while: {}, after: {} };
      const read = (fields: unknown) =>
        (
          backupToImport(
            { SETTINGS: [{ brew_order: { ...parts, fields } }] },
            [],
            current,
          ).SETTINGS as Record<string, unknown>[]
        )[0].brew_order;

      expect(read(['note', 'grind_size'])).toEqual({
        ...parts,
        fields: ['note', 'grind_size'],
      });
      for (const broken of ['note', { 0: 'note' }, ['note', 3], null]) {
        expect(read(broken)).toEqual(parts);
      }
    });

    it('leaves the backup as it is', () => {
      const backup = { SETTINGS: [{ brew_view: 1 }] };

      backupToImport(backup, ['BEANS'], current);

      expect(backup).toEqual({ SETTINGS: [{ brew_view: 1 }] });
    });

    for (const [name, backup] of [
      ['no settings', { BREWS: [] }],
      ['an empty list of settings', { SETTINGS: [] }],
      ['settings that are no object', { SETTINGS: [null] }],
    ] as const) {
      it(`refuses a backup with ${name}`, () => {
        expect(() =>
          backupToImport(backup, ['SETTINGS'], current),
        ).toThrowError(TypeError, 'The file holds no settings');
      });
    }
  });

  describe('brews stopped by weight', () => {
    const prep = (uuid: string, type: string) => ({
      config: { uuid },
      connectedPreparationDevice: { type: type as PreparationDeviceType },
    });
    const preparations = [
      prep('xenia', 'XENIA'),
      prep('sanremo', 'SANREMO_YOU'),
      prep('plain', 'NONE'),
    ];
    const brew = (
      uuid: string,
      preparation: string,
      params: object | undefined,
      flow_profile = `brews/${uuid}_flow_profile.json`,
    ) => ({
      uuid,
      method_of_preparation: preparation,
      flow_profile,
      preparationDeviceBrew: { params },
    });
    const uuids = (brews: { uuid: string }[]) => brews.map((each) => each.uuid);

    it('knows whether a machine of the kind is connected', () => {
      expect(hasMachine('xenia', preparations)).toBeTrue();
      expect(hasMachine('sanremo', preparations)).toBeTrue();
      expect(hasMachine('xenia', [prep('sanremo', 'SANREMO_YOU')])).toBeFalse();
      expect(hasMachine('sanremo', [prep('xenia', 'XENIA')])).toBeFalse();
      expect(hasMachine('xenia', [{ config: { uuid: 'x' } }])).toBeFalse();
    });

    it('takes the Xenia brews that stopped by weight and have a graph', () => {
      const brews = [
        brew('x1', 'xenia', { brew_by_weight_active: true }),
        brew('x2', 'xenia', { brew_by_weight_active: false }),
        brew('x3', 'xenia', undefined),
        brew('x4', 'plain', { brew_by_weight_active: true }),
        brew('x5', 'sanremo', { brew_by_weight_active: true }),
        brew('x6', 'xenia', { brew_by_weight_active: true }, ''),
      ];

      expect(uuids(brewsStoppedByWeight('xenia', preparations, brews))).toEqual(
        ['x1'],
      );
    });

    it('takes the Sanremo brews with a weight to stop at', () => {
      const brews = [
        brew('s1', 'sanremo', { stopAtWeight: 36 }),
        brew('s2', 'sanremo', { stopAtWeight: 0 }),
        brew('s3', 'sanremo', undefined),
        brew('s4', 'xenia', { stopAtWeight: 36 }),
        brew('s5', 'sanremo', { stopAtWeight: 0.1 }),
      ];

      expect(
        uuids(brewsStoppedByWeight('sanremo', preparations, brews)),
      ).toEqual(['s1', 's5']);
    });

    it('takes the first of more brews than the most, which come newest first, and keeps the order of fewer', () => {
      const brews = Array.from({ length: 3 }, (_, i) =>
        brew(`b${2 - i}`, 'sanremo', { stopAtWeight: 36 }),
      );

      expect(
        uuids(brewsStoppedByWeight('sanremo', preparations, brews, 2)),
      ).toEqual(['b2', 'b1']);
      expect(
        uuids(brewsStoppedByWeight('sanremo', preparations, brews, 3)),
      ).toEqual(['b2', 'b1', 'b0']);
      expect(uuids(brews)).toEqual(['b2', 'b1', 'b0']);
    });
  });

  describe('importKind', () => {
    const XLSX =
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

    it('tells a zip, a JSON and an Excel file by the type the device reports', () => {
      expect(importKind('backup.zip', 'application/zip')).toBe('zip');
      expect(importKind('a', 'application/x-zip-compressed')).toBe('zip');
      expect(importKind('Beanconqueror.json', 'application/json')).toBe('json');
      expect(importKind('beans.xlsx', XLSX)).toBe('xlsx');
    });

    it('goes by the type alone when the device reports one', () => {
      expect(importKind('backup.zip', 'application/octet-stream')).toBe(
        undefined,
      );
      expect(importKind('beans.xlsx', '')).toBe(undefined);
      // The Excel type at position 0 lacks its prefix and counts as none.
      expect(
        importKind(
          'beans.xlsx',
          'openxmlformats-officedocument.spreadsheetml.sheet',
        ),
      ).toBe(undefined);
    });

    it('tells a file of the browser by the ending of its name, in any case', () => {
      expect(importKind('Backup.ZIP')).toBe('zip');
      expect(importKind('a.b.json')).toBe('json');
      expect(importKind('beans.xlsx')).toBe('xlsx');
      expect(importKind('backup.zip.txt')).toBe(undefined);
      expect(importKind('noending')).toBe(undefined);
      // Without a dot the whole name is the ending, as before.
      expect(importKind('zip')).toBe('zip');
    });
  });

  describe('zipRefusal', () => {
    it('refuses a zip that holds no backup', () => {
      expect(zipRefusal(new NotABackupError('empty'))).toEqual({
        kind: 'refused',
        messageKey: 'IMPORT_NOT_A_BACKUP',
        problem: 'empty',
      });
    });

    it('refuses a split export with a missing part', () => {
      expect(zipRefusal(new IncompleteExportError('part 2 missing'))).toEqual({
        kind: 'refused',
        messageKey: 'IMPORT_ONLY_PART_OF_BACKUP',
        problem: 'part 2 missing',
      });
    });

    it('gives no answer for any other error', () => {
      expect(zipRefusal(new Error('disk'))).toBeUndefined();
      expect(zipRefusal('text')).toBeUndefined();
    });
  });
});
