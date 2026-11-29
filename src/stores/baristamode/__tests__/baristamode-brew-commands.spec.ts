import { TestBed } from '@angular/core/testing';

import BaristamodeBrew from '../../../classes/brew/baristamodeBrew';
import { BrewFlow } from '../../../classes/brew/brewFlow';
import { StorageClass } from '../../../classes/storageClass';
import { IBaristamodeBrew } from '../../../interfaces/brew/iBaristamodeBrew';
import { UIBaristamodeBrewStorage } from '../../../services/uiBaristamodeBrewStorage';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UILog } from '../../../services/uiLog';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { BaristamodeBrewCommands } from '../baristamode-brew-commands';
import { BaristamodeBrewStore } from '../baristamode-brew.store';

const KEY = 'BARISTAMODE_BREWS';

function storedShot(
  uuid: string,
  fields: Partial<IBaristamodeBrew> = {},
): IBaristamodeBrew {
  const shot = new BaristamodeBrew();
  Object.assign(shot, fields);
  shot.config.uuid = uuid;
  shot.config.unix_timestamp = 1_700_000_000;
  return JSON.parse(JSON.stringify(shot)) as IBaristamodeBrew;
}

/** A finished shot as the Sanremo YOU and the scale hand it over. */
function finishedShot(): BaristamodeBrew {
  const shot = new BaristamodeBrew();
  shot.brew_time = 27;
  shot.brew_beverage_quantity = 36.2;
  shot.desired_beverage_quantity = 36;
  shot.pressure_profile = 'P1';
  shot.water_volume_intake = 41;
  shot.method_of_preparation = 'sanremo';
  return shot;
}

function flowWithWeight(): BrewFlow {
  const flow = new BrewFlow();
  flow.weight.push({
    timestamp: '08:40:01.100',
    brew_time: '1.1',
    actual_weight: 1.5,
    old_weight: 0,
    actual_smoothed_weight: 1.5,
    old_smoothed_weight: 0,
    calculated_real_flow: 0,
    not_mutated_weight: 1.5,
  });
  return flow;
}

describe('BaristamodeBrewCommands', () => {
  let db: MemoryDatabase;
  let files: Map<string, string>;
  let fileHelper: {
    replaceInternalFileFromText: jasmine.Spy;
    deleteInternalFile: jasmine.Spy;
  };
  let logError: jasmine.Spy;
  let commands: BaristamodeBrewCommands;

  const stored = () => db.values.get(KEY) as IBaristamodeBrew[];

  beforeEach(() => {
    db = new MemoryDatabase();
    (
      StorageClass as unknown as { refusedWriteReported: boolean }
    ).refusedWriteReported = false;
    files = new Map([['baristamode/a_flow_profile.json', '{}']]);
    fileHelper = {
      replaceInternalFileFromText: jasmine
        .createSpy('replaceInternalFileFromText')
        .and.callFake((text: string, path: string) => {
          files.set(path, text);
          return Promise.resolve();
        }),
      deleteInternalFile: jasmine
        .createSpy('deleteInternalFile')
        .and.callFake((path: string) =>
          files.delete(path)
            ? Promise.resolve()
            : Promise.reject(new Error('File does not exist')),
        ),
    };
    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        { provide: UIFileHelper, useValue: fileHelper },
      ],
    });
    logError = (TestBed.inject(UILog) as unknown as { error: jasmine.Spy })
      .error;
  });

  async function start(
    shots: unknown[] = [
      storedShot('a', { flow_profile: 'baristamode/a_flow_profile.json' }),
      storedShot('b'),
    ],
  ): Promise<void> {
    db.values.set(KEY, shots);
    await TestBed.inject(UIBaristamodeBrewStorage).initializeStorage();
    commands = TestBed.inject(BaristamodeBrewCommands);
    expect(TestBed.inject(BaristamodeBrewStore).entries().length).toBe(
      shots.length,
    );
  }

  describe('recording a shot', () => {
    it('stores the shot, then its flow profile in a file named by its uuid', async () => {
      await start();
      const flow = flowWithWeight();

      const recorded = await commands.recordShot(finishedShot(), flow);

      const uuid = recorded.shot.config.uuid;
      const path = `baristamode/${uuid}_flow_profile.json`;
      expect(recorded.flowProfileLost).toBeFalse();
      expect(recorded.shot.flow_profile).toBe(path);
      expect(JSON.parse(files.get(path))).toEqual(
        JSON.parse(JSON.stringify(flow)),
      );
      const shot = stored()[2];
      expect(shot.config.uuid).toBe(uuid);
      expect([
        shot.brew_time,
        shot.brew_beverage_quantity,
        shot.desired_beverage_quantity,
        shot.pressure_profile,
        shot.water_volume_intake,
        shot.method_of_preparation,
        shot.flow_profile,
      ]).toEqual([27, 36.2, 36, 'P1', 41, 'sanremo', path]);
    });

    it('writes no file for a shot without any flow data', async () => {
      await start();
      const recorded = await commands.recordShot(
        finishedShot(),
        new BrewFlow(),
      );

      expect(recorded.flowProfileLost).toBeFalse();
      expect(recorded.shot.flow_profile).toBe('');
      expect(fileHelper.replaceInternalFileFromText).not.toHaveBeenCalled();
      expect(db.writes(KEY)).toBe(1);
    });

    it('writes no file and resolves undefined when the shot was not saved', async () => {
      await start();
      db.failingWrites.add(KEY);

      expect(
        await commands.recordShot(finishedShot(), flowWithWeight()),
      ).toBeUndefined();

      expect(fileHelper.replaceInternalFileFromText).not.toHaveBeenCalled();
      expect(stored().length).toBe(2);
    });

    it('keeps the shot and says the flow profile is lost when its file cannot be written', async () => {
      await start();
      fileHelper.replaceInternalFileFromText.and.rejectWith(
        new Error('disk full'),
      );

      const recorded = await commands.recordShot(
        finishedShot(),
        flowWithWeight(),
      );

      expect(recorded.flowProfileLost).toBeTrue();
      expect(stored()[2].flow_profile).toBe('');
      expect(logError).toHaveBeenCalledWith(
        'Barista mode - flow profile of the shot not written',
        'Error',
      );
    });

    it('keeps the file and says the flow profile is lost when the shot cannot point to it', async () => {
      await start();
      fileHelper.replaceInternalFileFromText.and.callFake(
        (text: string, path: string) => {
          files.set(path, text);
          db.failingWrites.add(KEY);
          return Promise.resolve();
        },
      );

      const recorded = await commands.recordShot(
        finishedShot(),
        flowWithWeight(),
      );

      expect(recorded.flowProfileLost).toBeTrue();
      expect(recorded.shot.flow_profile).toBe('');
      expect(stored()[2].flow_profile).toBe('');
      expect(
        files.has(`baristamode/${recorded.shot.config.uuid}_flow_profile.json`),
      ).toBeTrue();
    });
  });

  describe('deleting a shot', () => {
    it('removes the shot and then its flow profile file', async () => {
      await start();
      expect(await commands.deleteShot('a')).toBeTrue();

      expect(stored().map((shot) => shot.config.uuid)).toEqual(['b']);
      expect(fileHelper.deleteInternalFile).toHaveBeenCalledOnceWith(
        'baristamode/a_flow_profile.json',
      );
      expect(files.size).toBe(0);
    });

    it('removes no file for a shot without a flow profile', async () => {
      await start();
      expect(await commands.deleteShot('b')).toBeTrue();

      expect(fileHelper.deleteInternalFile).not.toHaveBeenCalled();
    });

    it('keeps the shot and its file when the shot cannot be removed', async () => {
      await start();
      db.failingWrites.add(KEY);

      expect(await commands.deleteShot('a')).toBeFalse();

      expect(stored().length).toBe(2);
      expect(fileHelper.deleteInternalFile).not.toHaveBeenCalled();
    });

    it('resolves false for a shot that is not stored', async () => {
      await start();
      expect(await commands.deleteShot('gone')).toBeFalse();

      expect(fileHelper.deleteInternalFile).not.toHaveBeenCalled();
    });

    it('keeps the file while a copy of the shot still points to it', async () => {
      await start([
        storedShot('a', { flow_profile: 'baristamode/a_flow_profile.json' }),
        storedShot('b'),
        storedShot('a', { flow_profile: 'baristamode/a_flow_profile.json' }),
      ]);

      expect(await commands.deleteShot('a')).toBeTrue();

      expect(stored().map((shot) => shot.config.uuid)).toEqual(['b', 'a']);
      expect(fileHelper.deleteInternalFile).not.toHaveBeenCalled();
    });

    it('logs a file that cannot be removed and still counts the shot as deleted', async () => {
      await start();
      files.clear();

      expect(await commands.deleteShot('a')).toBeTrue();

      expect(logError).toHaveBeenCalledWith(
        'Barista mode - flow profile of the deleted shot not removed',
        'Error',
      );
    });
  });

  describe('keeping the Visualizer id', () => {
    it('stores the id with the shot and counts the change up', async () => {
      await start();
      const rev = stored()[0].config.rev;

      expect(await commands.setVisualizerId('a', 'shot-1')).toBeTrue();

      expect(stored()[0].customInformation.visualizer_id).toBe('shot-1');
      expect(stored()[0].config.rev).toBe((rev ?? 0) + 1);
    });

    it('gives a shot without a place for it one', async () => {
      await start([{ ...storedShot('c'), customInformation: null }]);

      expect(await commands.setVisualizerId('c', 'shot-2')).toBeTrue();

      expect(stored()[0].customInformation).toEqual({
        visualizer_id: 'shot-2',
      });
    });

    it('resolves false and keeps the shot when it cannot be saved', async () => {
      await start();
      db.failingWrites.add(KEY);

      expect(await commands.setVisualizerId('a', 'shot-1')).toBeFalse();

      expect(stored()[0].customInformation.visualizer_id).toBe('');
    });
  });
});
