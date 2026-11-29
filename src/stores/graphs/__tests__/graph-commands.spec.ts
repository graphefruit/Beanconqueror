import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { BrewFlow } from '../../../classes/brew/brewFlow';
import { Graph } from '../../../classes/graph/graph';
import { FlowProfileReader } from '../../../components/brews/graph/flow-profile-reader.service';
import { REFERENCE_GRAPH_TYPE } from '../../../enums/brews/referenceGraphType';
import { IGraph } from '../../../interfaces/graph/iGraph';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIGraphHelper } from '../../../services/uiGraphHelper';
import { UIGraphStorage } from '../../../services/uiGraphStorage.service';
import { UILog } from '../../../services/uiLog';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import {
  GraphCommands,
  GraphSave,
  graphSavedOrReported,
} from '../graph-commands';
import { GraphStore } from '../graph.store';

const NOW = Date.parse('2026-04-01T09:00:00.000Z');

function storedGraph(uuid: string, fields: Partial<IGraph> = {}): IGraph {
  const graph = new Graph();
  Object.assign(graph, fields);
  graph.config.uuid = uuid;
  graph.config.unix_timestamp = 1_700_000_000;
  graph.config.created_at = 1_700_000_000_000;
  graph.config.rev = 3;
  return JSON.parse(JSON.stringify(graph)) as IGraph;
}

function flow(): BrewFlow {
  const data = new BrewFlow();
  data.weight = [
    {
      timestamp: '0',
      brew_time: '1',
      actual_weight: 2,
      old_weight: 1,
      actual_smoothed_weight: 2,
      old_smoothed_weight: 1,
      calculated_real_flow: 1,
      not_mutated_weight: 2,
    },
  ];
  return data;
}

describe('GraphCommands', () => {
  let db: MemoryDatabase;
  let storage: UIGraphStorage;
  let commands: GraphCommands;
  let native: boolean;
  /** Paths of the profile files there are, with their text. */
  let files: Map<string, string>;
  let saveGraph: jasmine.Spy;
  let deleteInternalFile: jasmine.Spy;
  let replaceInternalFileKeepingCopy: jasmine.Spy;
  let renameInternalFile: jasmine.Spy;
  let logError: jasmine.Spy;
  let logWarn: jasmine.Spy;

  const stored = () => db.values.get('GRAPH') as IGraph[];
  const storedOne = (uuid: string) =>
    stored().find((graph) => graph.config.uuid === uuid);

  beforeEach(async () => {
    spyOn(Date, 'now').and.returnValue(NOW);
    native = true;
    files = new Map([['graphs/a_flow_profile.json', 'old']]);
    saveGraph = jasmine
      .createSpy('saveGraph')
      .and.callFake((id: string, data: BrewFlow) => {
        const path = 'graphs/' + id + '_flow_profile.json';
        files.set(path, JSON.stringify(data));
        return Promise.resolve(path);
      });
    deleteInternalFile = jasmine
      .createSpy('deleteInternalFile')
      .and.callFake((path: string) =>
        files.delete(path)
          ? Promise.resolve()
          : Promise.reject(new Error('no file')),
      );
    replaceInternalFileKeepingCopy = jasmine
      .createSpy('replaceInternalFileKeepingCopy')
      .and.callFake((text: string, path: string, copyPath: string) => {
        if (!files.has(path)) {
          return Promise.reject(new Error('no file'));
        }
        files.set(copyPath, files.get(path));
        files.set(path, text);
        return Promise.resolve();
      });
    renameInternalFile = jasmine
      .createSpy('renameInternalFile')
      .and.callFake((from: string, to: string) => {
        files.set(to, files.get(from));
        files.delete(from);
        return Promise.resolve();
      });
    logError = jasmine.createSpy('error');
    logWarn = jasmine.createSpy('warn');
    db = new MemoryDatabase();
    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        { provide: Platform, useValue: { is: () => native } },
        { provide: UIGraphHelper, useValue: { saveGraph } },
        {
          provide: UIFileHelper,
          useValue: {
            deleteInternalFile,
            replaceInternalFileKeepingCopy,
            renameInternalFile,
            statInternalFile: (path: string) =>
              Promise.resolve(files.has(path) ? {} : undefined),
          },
        },
        { provide: UIBrewStorage, useValue: {} },
        {
          provide: UILog,
          useValue: {
            error: logError,
            warn: logWarn,
            log: () => undefined,
            info: () => undefined,
            debug: () => undefined,
          },
        },
      ],
    });
    db.values.set('GRAPH', [
      storedGraph('a', {
        name: 'Turbo',
        note: 'Fast',
        flow_profile: 'graphs/a_flow_profile.json',
      }),
      storedGraph('b', { name: 'Blooming', finished: true }),
    ]);
    storage = TestBed.inject(UIGraphStorage);
    await storage.initializeStorage();
    commands = TestBed.inject(GraphCommands);
    // The store has read the collection.
    await Promise.resolve();
    expect(TestBed.inject(GraphStore).entries().length).toBe(2);
  });

  function form(uuid: string, fields: Partial<IGraph>): Graph {
    const graph = new Graph();
    graph.initializeByObject(JSON.parse(JSON.stringify(storedOne(uuid))));
    Object.assign(graph, fields);
    return graph;
  }

  /** The file a brew reads when it uses the graph as reference. */
  const referenceFile = (uuid: string) =>
    TestBed.inject(FlowProfileReader).referencePath({
      type: REFERENCE_GRAPH_TYPE.GRAPH,
      uuid,
    });

  describe('adding', () => {
    it('adds the graph, then names its profile file after its uuid', async () => {
      const graph = new Graph();
      graph.name = 'Slayer';
      graph.note = 'Long';
      const writes = db.writes('GRAPH');

      expect(await commands.add(graph, flow())).toBe('saved');

      expect(db.writes('GRAPH')).toBe(writes + 2);
      const added = stored()[2];
      expect([added.name, added.note, added.finished]).toEqual([
        'Slayer',
        'Long',
        false,
      ]);
      const uuid = added.config.uuid;
      expect(added.flow_profile).toBe('graphs/' + uuid + '_flow_profile.json');
      expect(referenceFile(uuid)).toBe(added.flow_profile);
      expect(files.get(added.flow_profile)).toBe(JSON.stringify(flow()));
      expect(graph.flow_profile).toBe('');
    });

    it('takes the graph back and says so when the profile is not written', async () => {
      saveGraph.and.rejectWith(new Error('disk full'));

      expect(await commands.add(new Graph(), flow())).toBe('profileNotSaved');

      expect(stored().length).toBe(2);
      expect(storage.getAllEntries().length).toBe(2);
      expect(logError).toHaveBeenCalledWith(
        'Graph - Add - flow profile not saved',
        jasmine.any(Error),
      );
    });

    it('takes graph and profile back when the path is not saved', async () => {
      spyOn(TestBed.inject(GraphStore), 'update').and.resolveTo(false);

      expect(await commands.add(new Graph(), flow())).toBe('notSaved');

      expect(stored().length).toBe(2);
      expect([...files.keys()]).toEqual(['graphs/a_flow_profile.json']);
    });

    it('keeps the file of a graph it could not take back', async () => {
      const store = TestBed.inject(GraphStore);
      spyOn(store, 'update').and.resolveTo(false);
      spyOn(store, 'remove').and.resolveTo(false);

      expect(await commands.add(new Graph(), flow())).toBe('notSaved');

      const added = stored()[2];
      expect(files.has(referenceFile(added.config.uuid) ?? '')).toBeTrue();
      expect(logError).toHaveBeenCalledWith(
        'Graph - Add - graph without its profile not taken back',
      );
    });

    it('writes no profile when the graph is not saved', async () => {
      db.failingWrites.add('GRAPH');

      expect(await commands.add(new Graph(), flow())).toBe('notSaved');

      expect(saveGraph).not.toHaveBeenCalled();
      expect([...files.keys()]).toEqual(['graphs/a_flow_profile.json']);
      expect(storage.getAllEntries().length).toBe(2);
    });

    it('stores the graph without a file in the browser build', async () => {
      native = false;

      expect(await commands.add(new Graph(), flow())).toBe('saved');

      expect(saveGraph).not.toHaveBeenCalled();
      expect(stored()[2].flow_profile).toBe('');
    });
  });

  describe('editing', () => {
    it('stores name and note and counts the change up', async () => {
      const graph = form('a', {
        name: 'Turbo 2',
        note: 'Faster',
        flow_profile: 'other',
        finished: true,
      });
      graph.config.created_at = 1;

      expect(await commands.edit(graph)).toBe('saved');

      const edited = storedOne('a');
      expect([edited.name, edited.note, edited.finished]).toEqual([
        'Turbo 2',
        'Faster',
        false,
      ]);
      expect(edited.flow_profile).toBe('graphs/a_flow_profile.json');
      expect(edited.config.rev).toBe(4);
      expect(edited.config.updated_at).toBe(NOW);
      expect(edited.config.created_at).toBe(1_700_000_000_000);
      expect(saveGraph).not.toHaveBeenCalled();
      expect(files.get('graphs/a_flow_profile.json')).toBe('old');
    });

    it('replaces the profile at the path brews read and keeps no copy', async () => {
      expect(await commands.edit(form('a', {}), flow())).toBe('saved');

      expect(storedOne('a').flow_profile).toBe('graphs/a_flow_profile.json');
      expect(referenceFile('a')).toBe('graphs/a_flow_profile.json');
      expect([...files.keys()]).toEqual(['graphs/a_flow_profile.json']);
      expect(files.get('graphs/a_flow_profile.json')).toBe(
        JSON.stringify(flow()),
      );
      expect(replaceInternalFileKeepingCopy).toHaveBeenCalledOnceWith(
        JSON.stringify(flow()),
        'graphs/a_flow_profile.json',
        'graphs/a_flow_profile.before-edit.json',
      );
    });

    it('keeps graph and old profile when the new profile is not written', async () => {
      replaceInternalFileKeepingCopy.and.rejectWith(new Error('disk full'));
      const writes = db.writes('GRAPH');

      expect(await commands.edit(form('a', { name: 'Lost' }), flow())).toBe(
        'profileNotSaved',
      );

      expect(db.writes('GRAPH')).toBe(writes);
      expect(storage.getByUUID('a').name).toBe('Turbo');
      expect(files.get('graphs/a_flow_profile.json')).toBe('old');
      expect(logError).toHaveBeenCalledWith(
        'Graph - Edit - flow profile not saved',
        jasmine.any(Error),
      );
    });

    it('moves the old profile back when the graph is not saved', async () => {
      db.failingWrites.add('GRAPH');

      expect(await commands.edit(form('a', { name: 'Lost' }), flow())).toBe(
        'notSaved',
      );

      expect(storage.getByUUID('a').name).toBe('Turbo');
      expect(storage.getByUUID('a').flow_profile).toBe(
        'graphs/a_flow_profile.json',
      );
      expect([...files.keys()]).toEqual(['graphs/a_flow_profile.json']);
      expect(files.get('graphs/a_flow_profile.json')).toBe('old');
    });

    it('logs when the old profile could not be moved back', async () => {
      db.failingWrites.add('GRAPH');
      renameInternalFile.and.rejectWith(new Error('busy'));

      expect(await commands.edit(form('a', {}), flow())).toBe('notSaved');

      expect(files.get('graphs/a_flow_profile.before-edit.json')).toBe('old');
      expect(logError).toHaveBeenCalledWith(
        'Graph - Edit - flow profile from before not restored',
        jasmine.any(Error),
      );
    });

    it('gives a graph without a file its profile at the path brews read', async () => {
      expect(await commands.edit(form('b', {}), flow())).toBe('saved');

      expect(storedOne('b').flow_profile).toBe('graphs/b_flow_profile.json');
      expect(files.get(referenceFile('b') ?? '')).toBe(JSON.stringify(flow()));
      expect(replaceInternalFileKeepingCopy).not.toHaveBeenCalled();
    });

    it('deletes the new file of a graph without one when it is not saved', async () => {
      db.failingWrites.add('GRAPH');

      expect(await commands.edit(form('b', {}), flow())).toBe('notSaved');

      expect(storage.getByUUID('b').flow_profile).toBe('');
      expect([...files.keys()]).toEqual(['graphs/a_flow_profile.json']);
    });

    it('keeps the stored path in the browser build', async () => {
      native = false;

      expect(await commands.edit(form('a', {}), flow())).toBe('saved');

      expect(storedOne('a').flow_profile).toBe('graphs/a_flow_profile.json');
      expect(files.size).toBe(1);
    });

    it('stores nothing for a graph that is not stored', async () => {
      const writes = db.writes('GRAPH');
      const graph = new Graph();
      graph.config.uuid = 'x';

      expect(await commands.edit(graph)).toBe('notSaved');
      expect(await commands.archive('x')).toBeFalse();

      expect(db.writes('GRAPH')).toBe(writes);
    });
  });

  describe('archiving', () => {
    it('archives a graph and keeps the rest', async () => {
      expect(await commands.archive('a')).toBeTrue();

      expect(storedOne('a').finished).toBeTrue();
      expect(storedOne('a').note).toBe('Fast');
    });

    it('leaves the graph current when it could not be saved', async () => {
      db.failingWrites.add('GRAPH');

      expect(await commands.archive('a')).toBeFalse();

      expect(storage.getByUUID('a').finished).toBeFalse();
      expect(storedOne('a').finished).toBeFalse();
    });
  });

  describe('deleting', () => {
    const entry = (uuid: string) =>
      TestBed.inject(GraphStore)
        .entries()
        .find((graph) => graph.config.uuid === uuid);

    it('deletes the entry, then its file', async () => {
      const graph = entry('a');
      deleteInternalFile.and.callFake((path: string) => {
        // The entry is gone before its file.
        expect(storedOne('a')).toBeUndefined();
        files.delete(path);
        return Promise.resolve();
      });

      expect(await commands.delete(graph)).toBeTrue();

      expect(stored().map((stays) => stays.config.uuid)).toEqual(['b']);
      expect(files.size).toBe(0);
    });

    it('keeps entry and file when the entry could not be deleted', async () => {
      db.failingWrites.add('GRAPH');

      expect(await commands.delete(entry('a'))).toBeFalse();

      expect(storage.getByUUID('a')).toBeDefined();
      expect(files.size).toBe(1);
    });

    it('takes a graph that is gone already as deleted', async () => {
      const graph = entry('a');
      await storage.removeByUUID('a');
      const writes = db.writes('GRAPH');

      expect(await commands.delete(graph)).toBeTrue();

      expect(db.writes('GRAPH')).toBe(writes);
      expect(files.size).toBe(0);
    });

    it('deletes a graph whose file is missing', async () => {
      files.clear();

      expect(await commands.delete(entry('a'))).toBeTrue();

      expect(storedOne('a')).toBeUndefined();
      expect(logWarn).toHaveBeenCalledWith(
        'Graph - flow profile file not deleted',
        jasmine.any(Error),
      );
    });

    it('deletes no file for a graph without one', async () => {
      expect(await commands.delete(entry('b'))).toBeTrue();

      expect(deleteInternalFile).not.toHaveBeenCalled();
    });
  });
});

describe('graphSavedOrReported', () => {
  let showMessage: jasmine.Spy;

  beforeEach(() => {
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
  });

  const run = (result: GraphSave) =>
    graphSavedOrReported({ showMessage }, () => Promise.resolve(result));

  it('tells nothing when saved', async () => {
    expect(await run('saved')).toBeTrue();
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('tells once that the profile was not saved', async () => {
    expect(await run('profileNotSaved')).toBeFalse();
    expect(showMessage).toHaveBeenCalledOnceWith(
      'GRAPH_FLOW_PROFILE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
  });

  it('tells once that the graph was not saved', async () => {
    expect(await run('notSaved')).toBeFalse();
    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
  });
});
