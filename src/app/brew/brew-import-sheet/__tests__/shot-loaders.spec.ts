import { GaggimateDevice } from '../../../../classes/preparationDevice/gaggimate/gaggimateDevice';
import { GaggiuinoDevice } from '../../../../classes/preparationDevice/gaggiuino/gaggiuinoDevice';
import { MeticulousDevice } from '../../../../classes/preparationDevice/meticulous/meticulousDevice';
import {
  GaggimateImportOptions,
  gaggimateLoader,
  gaggiuinoLoader,
  meticulousLoader,
} from '../shot-loaders';

const OPTIONS: GaggimateImportOptions = {
  threshold: 0.1,
  targetTemperature: false,
  maxRating: 5,
  step: 1,
  importedId: 0,
  importedTimestamp: 0,
};

const never = () => false;
const noProgress = () => undefined;

function indexShot(id: number, timestamp = 1000 + id) {
  return {
    id,
    timestamp,
    profile: `P${id}`,
    profileId: `p${id}`,
    duration: 30_000,
    avgTemp: 92,
    rating: 0,
  };
}

describe('shot loaders', () => {
  describe('gaggimateLoader', () => {
    let device: jasmine.SpyObj<GaggimateDevice>;

    beforeEach(() => {
      device = jasmine.createSpyObj<GaggimateDevice>('GaggimateDevice', [
        'getRecentShots',
        'getLatestShotsToImport',
        'getShotSlog',
        'getShotNotesFile',
        'getAllShots',
      ]);
      device.getLatestShotsToImport.and.returnValue(2);
      device.getShotSlog.and.resolveTo({
        samples: [{ t: 25_000, v: 36, cp: 9, tt: 93 }],
        version: 5,
      } as never);
      device.getShotNotesFile.and.resolveTo({ notes: 'Fine' });
    });

    it('loads the latest shots one by one with their notes', async () => {
      device.getRecentShots.and.resolveTo(
        JSON.stringify([indexShot(3), indexShot(2), indexShot(1)]),
      );
      const progress = jasmine.createSpy('progress');

      const page = await gaggimateLoader(device, OPTIONS).list(progress, never);

      expect(page.entries.map((entry) => entry.id)).toEqual([3, 2]);
      expect(progress.calls.allArgs()).toEqual([
        [1, 2],
        [2, 2],
      ]);
      const shot = await page.entries[0].load();
      expect(shot.notes).toBe('Fine');
      expect(shot.ms).toBe(30_000);
    });

    it('counts a shot only once it is loaded', async () => {
      device.getRecentShots.and.resolveTo(
        JSON.stringify([indexShot(3), indexShot(2)]),
      );
      const progress = jasmine.createSpy('progress');
      const counted: number[] = [];
      device.getShotSlog.and.callFake(() => {
        counted.push(progress.calls.count());
        return Promise.resolve({
          samples: [{ t: 25_000, v: 36, cp: 9, tt: 93 }],
          version: 5,
        } as never);
      });

      await gaggimateLoader(device, OPTIONS).list(progress, never);

      expect(counted).toEqual([0, 1]);
      expect(progress.calls.allArgs()).toEqual([
        [1, 2],
        [2, 2],
      ]);
    });

    it('lists the shot of this brew first, from the whole index if needed', async () => {
      device.getRecentShots.and.resolveTo(
        JSON.stringify([indexShot(3), indexShot(2)]),
      );
      device.getAllShots.and.resolveTo([indexShot(1, 500)]);

      const page = await gaggimateLoader(device, {
        ...OPTIONS,
        importedId: 1,
        importedTimestamp: 500,
      }).list(noProgress, never);

      expect(page.entries.map((entry) => entry.id)).toEqual([1, 3, 2]);
    });

    it('stops on "Cancel" with what it loaded', async () => {
      device.getRecentShots.and.resolveTo(
        JSON.stringify([indexShot(3), indexShot(2)]),
      );
      let calls = 0;

      const page = await gaggimateLoader(device, OPTIONS).list(
        noProgress,
        () => calls++ > 0,
      );

      expect(page.entries.length).toBe(1);
      expect(page.problem).toBeUndefined();
    });

    it('rejects when the GaggiMate cannot be reached', async () => {
      device.getRecentShots.and.resolveTo(null);

      await expectAsync(
        gaggimateLoader(device, OPTIONS).list(noProgress, never),
      ).toBeRejected();
    });

    it('says the shots could not be read when none of them can be read', async () => {
      device.getRecentShots.and.resolveTo(JSON.stringify([indexShot(1)]));
      device.getShotSlog.and.rejectWith(
        new Error('Header size mismatch for v9'),
      );
      spyOn(console, 'error');

      const page = await gaggimateLoader(device, OPTIONS).list(
        noProgress,
        never,
      );

      expect(page.entries).toEqual([]);
      expect(page.problem).toEqual({
        key: 'PREPARATION_DEVICE.TYPE_GAGGIMATE.ERROR_RECENT_SHOTS_UNREADABLE',
      });
    });

    it('has nothing to list for an empty history', async () => {
      device.getRecentShots.and.resolveTo('[]');

      const page = await gaggimateLoader(device, OPTIONS).list(
        noProgress,
        never,
      );

      expect(page).toEqual({ entries: [] });
    });
  });

  describe('gaggiuinoLoader', () => {
    let device: jasmine.SpyObj<GaggiuinoDevice>;

    /** A shot as the machine stores it. */
    const storedShot = (id: number) => ({
      id,
      timestamp: 1000 + id,
      profile: { id: 1, name: 'Adaptive', waterTemperature: 93 },
      datapoints: {
        timeInShot: [10, 300],
        pumpFlow: [0, 20],
        shotWeight: [0, 380],
        pressure: [10, 90],
        temperature: [930, 930],
      },
    });
    /** One it has not stored completely. */
    const brokenShot = (id: number) => {
      const shot = storedShot(id);
      delete shot.datapoints.pumpFlow;
      return shot;
    };
    /** The last shot has the number 7. */
    const list = (
      shot: (id: number) => object | null,
      cancelled: () => boolean = never,
    ) => {
      device.getShotData.and.callFake((id: number) =>
        Promise.resolve(shot(id)),
      );
      return gaggiuinoLoader(device, 0.1).list(noProgress, cancelled);
    };

    beforeEach(() => {
      device = jasmine.createSpyObj<GaggiuinoDevice>('GaggiuinoDevice', [
        'getLastShotId',
        'getShotData',
      ]);
      device.getLastShotId.and.resolveTo(7);
    });

    it('loads the last six shots and skips missing ones', async () => {
      const page = await list((id) => (id === 5 ? null : storedShot(id)));

      expect(page.entries.map((entry) => entry.id)).toEqual([7, 6, 4, 3, 2]);
      expect(page.entries[0].weight).toBe(38);
      expect(page.entries[0].ms).toBe(30_000);
      expect(page.problem).toBeUndefined();
    });

    it('lists the other shots where one was not stored completely', async () => {
      spyOn(console, 'error');

      const page = await list((id) =>
        id === 6 ? brokenShot(id) : storedShot(id),
      );

      expect(page.entries.map((entry) => entry.id)).toEqual([7, 5, 4, 3, 2]);
      expect(page.problem).toBeUndefined();
      expect(console.error).toHaveBeenCalledTimes(1);
    });

    it('says that the shots could not be read where none of them can be', async () => {
      spyOn(console, 'error');

      const page = await list(brokenShot);

      expect(page).toEqual({
        entries: [],
        problem: {
          key: 'PREPARATION_DEVICE.TYPE_GAGGIUINO.ERROR_RECENT_SHOTS_UNREADABLE',
        },
      });
    });

    it('says nothing of that after "Cancel", nor without any shot', async () => {
      spyOn(console, 'error');
      let calls = 0;

      expect(await list(brokenShot, () => calls++ > 0)).toEqual({
        entries: [],
      });
      expect(await list(() => null)).toEqual({ entries: [] });
    });

    it('rejects when the Gaggiuino cannot be reached', async () => {
      device.getLastShotId.and.resolveTo(null);

      await expectAsync(
        gaggiuinoLoader(device, 0.1).list(noProgress, never),
      ).toBeRejected();
    });
  });

  describe('meticulousLoader', () => {
    it('lists the history in pages and loads a shot on choosing', async () => {
      const device = jasmine.createSpyObj<MeticulousDevice>(
        'MeticulousDevice',
        ['getHistory', 'getHistoryEntryDetails'],
      );
      const listed = Array.from(
        { length: MeticulousDevice.PAGE_SIZE },
        (_, i) => ({
          id: `m${i}`,
          time: 2000 - i,
          profile: { name: 'Classic' },
        }),
      );
      device.getHistory.and.resolveTo(listed as never);
      device.getHistoryEntryDetails.and.resolveTo({
        id: 'm0',
        time: 2000,
        profile: { name: 'Classic', temperature: 92 },
        data: [{ time: 29_000, shot: { weight: 36 } }],
      } as never);

      const page = await meticulousLoader(device, 0.1).list(noProgress, never);

      expect(page.entries.length).toBe(MeticulousDevice.PAGE_SIZE);
      expect(page.entries[0].profile).toBe('Classic');
      const shot = await page.entries[0].load();
      expect(shot.beverageQuantity).toBe(36);
      await page.more();
      expect(device.getHistory.calls.mostRecent().args).toEqual([
        2000 - MeticulousDevice.PAGE_SIZE + 1,
      ]);
    });

    it('has no more pages after a short one, and fails a shot without data', async () => {
      const device = jasmine.createSpyObj<MeticulousDevice>(
        'MeticulousDevice',
        ['getHistory', 'getHistoryEntryDetails'],
      );
      device.getHistory.and.resolveTo([
        { id: 'm1', time: 0, name: 'Shot' },
      ] as never);
      device.getHistoryEntryDetails.and.resolveTo(undefined);

      const page = await meticulousLoader(device, 0.1).list(noProgress, never);

      expect(page.more).toBeUndefined();
      expect(page.entries[0].profile).toBe('Shot');
      await expectAsync(page.entries[0].load()).toBeRejected();
    });
  });
});
