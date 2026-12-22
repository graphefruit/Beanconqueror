import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { BrewFlow, IBrewWeightFlow } from '../../../classes/brew/brewFlow';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UILog } from '../../../services/uiLog';
import { createMockUILog } from '../../../test-utils';
import { FakeDisk } from '../../../test-utils/fake-disk';
import { FlowFiles } from '../flow-files';

const PATH = 'brews/a_flow_profile.json';

/** A graph as it is on the disk. */
function graphOf(grams: number): string {
  const flow = new BrewFlow();
  flow.weight.push({ actual_weight: grams } as IBrewWeightFlow);
  return JSON.stringify(flow);
}

describe('FlowFiles', () => {
  const flow = new BrewFlow();
  const graph = JSON.stringify(flow);
  let disk: FakeDisk;
  let capacitor: boolean;
  let files: FlowFiles;

  beforeEach(() => {
    disk = new FakeDisk();
    capacitor = true;
    TestBed.configureTestingModule({
      providers: [
        { provide: UIFileHelper, useValue: disk },
        { provide: Platform, useValue: { is: () => capacitor } },
        { provide: UILog, useValue: createMockUILog() },
      ],
    });
    files = TestBed.inject(FlowFiles);
  });

  const read = async () => JSON.stringify(await files.read(PATH));

  describe('reading a graph', () => {
    it('gives what was written', async () => {
      await files.write(PATH, flow);

      expect(await read()).toBe(graph);
    });

    it('fails where there is none, or a broken one, so the caller can tell', async () => {
      await expectAsync(files.read(PATH)).toBeRejected();

      disk.files.set(PATH, 'broken');

      await expectAsync(files.read(PATH)).toBeRejected();
    });
  });

  describe('writing a graph', () => {
    it('gives the path its entry is to name', async () => {
      expect(await files.write(PATH, flow)).toBe(PATH);

      expect([...disk.files]).toEqual([[PATH, graph]]);
    });

    it('fails when the file cannot be written, so the caller can tell', async () => {
      disk.refuses = (action) => action === 'write';

      await expectAsync(files.write(PATH, flow)).toBeRejected();
    });

    it('gives no path in the browser, which has no files', async () => {
      capacitor = false;

      expect(await files.write(PATH, flow)).toBe('');
      expect(disk.files.size).toBe(0);
    });
  });

  describe('storing an entry with its graph', () => {
    let store: jasmine.Spy<(path: string) => Promise<boolean>>;
    let onDiskWhileStoring: [string, string][];

    beforeEach(() => {
      store = jasmine.createSpy('store').and.callFake(() => {
        onDiskWhileStoring = [...disk.files];
        return Promise.resolve(true);
      });
    });

    it('replaces the former graph only once the entry is stored', async () => {
      disk.files.set(PATH, 'former');

      expect(await files.replace(PATH, flow, store)).toBe('replaced');

      expect(store).toHaveBeenCalledOnceWith(PATH);
      expect(onDiskWhileStoring).toContain([PATH, 'former']);
      expect([...disk.files]).toEqual([[PATH, graph]]);
    });

    it('gives a first graph its name at once, so it needs no move', async () => {
      disk.refuses = (action) => action === 'move';

      expect(await files.replace(PATH, flow, store)).toBe('replaced');

      expect(store).toHaveBeenCalledOnceWith(PATH);
      expect([...disk.files]).toEqual([[PATH, graph]]);
    });

    for (const [name, answer] of Object.entries({
      'is not stored': () => Promise.resolve(false),
      'cannot be stored for an error': () =>
        Promise.reject(new Error('storage closed')),
    })) {
      it(`keeps the former graph when the entry ${name}`, async () => {
        disk.files.set(PATH, 'former');

        const result = await files
          .replace(PATH, flow, answer)
          .catch(() => 'failed');

        expect(['notStored', 'failed']).toContain(result);
        expect([...disk.files]).toEqual([[PATH, 'former']]);
        // The next one does not wait for it in vain.
        expect(await files.replace(PATH, flow, store)).toBe('replaced');
      });

      it(`leaves no first graph behind when the entry ${name}`, async () => {
        const result = await files
          .replace(PATH, flow, answer)
          .catch(() => 'failed');

        expect(['notStored', 'failed']).toContain(result);
        expect(disk.files.size).toBe(0);
      });
    }

    it('stores nothing when the graph cannot be written', async () => {
      disk.files.set(PATH, 'former');
      disk.refuses = (action) => action === 'write';

      expect(await files.replace(PATH, flow, store)).toBe('notWritten');

      expect(store).not.toHaveBeenCalled();
      expect([...disk.files]).toEqual([[PATH, 'former']]);
    });

    it('keeps the former graph when the new one cannot take its place', async () => {
      disk.files.set(PATH, 'former');
      let moves = 0;
      disk.refuses = (action, path) =>
        action === 'move' && path === PATH && ++moves === 1;

      expect(await files.replace(PATH, flow, store)).toBe('notReplaced');

      expect([...disk.files]).toEqual([[PATH, 'former']]);
    });

    it('keeps the former graph when it cannot make room for the new one', async () => {
      disk.files.set(PATH, 'former');
      disk.refuses = (action) => action === 'move';

      expect(await files.replace(PATH, flow, store)).toBe('notReplaced');

      expect([...disk.files]).toEqual([[PATH, 'former']]);
    });

    it('replaces a graph beside which an earlier try has left its files', async () => {
      disk.files.set(PATH, 'former');
      disk.files.set('brews/a_flow_profile.new.json', 'left over');
      disk.files.set('brews/a_flow_profile.former.json', 'left over');

      expect(await files.replace(PATH, flow, store)).toBe('replaced');

      expect([...disk.files]).toEqual([[PATH, graph]]);
    });

    it('gives the new graph to who reads it while it takes its place', async () => {
      disk.files.set(PATH, graphOf(30));
      let shown: Promise<string> | undefined;
      // The views of an entry read its graph again as soon as it is stored.
      store.and.callFake(() => {
        shown = read();
        return Promise.resolve(true);
      });

      expect(await files.replace(PATH, flow, store)).toBe('replaced');

      expect(await shown).toBe(graph);
      expect([...disk.files]).toEqual([[PATH, graph]]);
    });

    describe('while no file can be moved to the path any more', () => {
      const former = graphOf(30);

      beforeEach(async () => {
        disk.files.set(PATH, former);
        disk.refuses = (action, path) => action === 'move' && path === PATH;

        expect(await files.replace(PATH, flow, store)).toBe('notReplaced');
      });

      it('keeps the former graph, which can be read once a file can be moved again', async () => {
        await expectAsync(read()).toBeRejected();
        expect([...disk.files.values()]).toEqual([former]);

        disk.refuses = () => false;

        expect(await read()).toBe(former);
        expect([...disk.files]).toEqual([[PATH, former]]);
      });

      it('keeps the former graph when the next try is not stored', async () => {
        disk.refuses = () => false;
        store.and.resolveTo(false);

        expect(await files.replace(PATH, flow, store)).toBe('notStored');

        expect([...disk.files]).toEqual([[PATH, former]]);
      });

      it('replaces the former graph with the next try', async () => {
        disk.refuses = () => false;

        expect(await files.replace(PATH, flow, store)).toBe('replaced');

        expect(onDiskWhileStoring).toContain([PATH, former]);
        expect([...disk.files]).toEqual([[PATH, graph]]);
      });
    });

    // The entry is stored by then, so the new graph belongs to it.
    describe('after the app ended between the two moves', () => {
      beforeEach(async () => {
        disk.files.set(PATH, graphOf(30));
        const move = disk.renameInternalFile.bind(disk);
        const moves = spyOn(disk, 'renameInternalFile').and.callFake(
          (from, to) =>
            to === PATH ? new Promise(() => undefined) : move(from, to),
        );
        const recorded = JSON.parse(graphOf(36)) as BrewFlow;
        void files.replace(PATH, recorded, store);
        await new Promise((resolve) => setTimeout(resolve));
        expect(store).toHaveBeenCalledTimes(1);
        expect(disk.files.has(PATH)).toBeFalse();

        // The app starts anew on the disk as it is.
        moves.and.callThrough();
        files = TestBed.runInInjectionContext(() => new FlowFiles());
      });

      it('reads the new graph, however many ask for it at once', async () => {
        expect(await Promise.all([read(), read()])).toEqual([
          graphOf(36),
          graphOf(36),
        ]);
        expect([...disk.files]).toEqual([[PATH, graphOf(36)]]);
      });

      it('replaces the new graph like any other', async () => {
        expect(await files.replace(PATH, flow, store)).toBe('replaced');

        expect(onDiskWhileStoring).toContain([PATH, graphOf(36)]);
        expect([...disk.files]).toEqual([[PATH, graph]]);
      });
    });

    it('stores the entry without a path in the browser', async () => {
      capacitor = false;

      expect(await files.replace(PATH, flow, store)).toBe('replaced');
      expect(store).toHaveBeenCalledOnceWith('');

      store.and.resolveTo(false);
      expect(await files.replace(PATH, flow, store)).toBe('notStored');
      expect(disk.files.size).toBe(0);
    });
  });

  describe('deleting a graph', () => {
    it('removes its file', async () => {
      disk.files.set(PATH, 'former');

      await files.delete(PATH);

      expect(disk.files.size).toBe(0);
    });

    it('goes on where there is no file or no path', async () => {
      await expectAsync(files.delete(PATH)).toBeResolved();
      await expectAsync(files.delete('')).toBeResolved();
      await expectAsync(files.delete(undefined)).toBeResolved();
    });
  });
});
