import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { EMPTY } from 'rxjs';

import { Brew } from '../../../classes/brew/brew';
import { BrewFlow } from '../../../classes/brew/brewFlow';
import { IBrew } from '../../../interfaces/brew/iBrew';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { FakeDisk } from '../../../test-utils/fake-disk';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { StoreHub } from '../../core/store-hub';
import { BrewCommands } from '../brew-commands';
import { BrewOverviewStore } from '../brew-overview.store';

const NOW = Date.parse('2026-04-01T09:00:00.000Z');

function storedBrew(uuid: string, fields: Partial<IBrew> = {}): IBrew {
  const brew = new Brew();
  Object.assign(brew, fields);
  brew.config.uuid = uuid;
  brew.config.unix_timestamp = 1_700_000_000;
  brew.config.rev = 3;
  return JSON.parse(JSON.stringify(brew)) as IBrew;
}

describe('BrewCommands', () => {
  let db: MemoryDatabase;
  let disk: FakeDisk;
  let storage: UIBrewStorage;
  let commands: BrewCommands;

  const stored = () => db.entries<IBrew>('BREWS');
  const storedOne = (uuid: string) =>
    stored().find((brew) => brew.config.uuid === uuid);

  beforeEach(async () => {
    spyOn(Date, 'now').and.returnValue(NOW);
    db = new MemoryDatabase();
    disk = new FakeDisk();
    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        { provide: UIFileHelper, useValue: disk },
        {
          provide: Platform,
          useValue: { is: () => true, pause: EMPTY, resume: EMPTY },
        },
      ],
    });
    db.values.set('BREWS', [
      storedBrew('a', { bean: 'bean', note: 'old', rating: 2 }),
      storedBrew('former', { bean: 'bean', best_brew: true }),
      storedBrew('other-bean', { bean: 'other', best_brew: true }),
    ]);
    storage = TestBed.inject(UIBrewStorage);
    await storage.initializeStorage();
    commands = TestBed.inject(BrewCommands);
  });

  it('marks a favourite and takes the mark off again, counting the change up', async () => {
    expect(await commands.setFavourite('a', true)).toBeTrue();
    expect(storedOne('a').favourite).toBeTrue();
    expect(storedOne('a').config.rev).toBe(4);
    expect(storedOne('a').config.updated_at).toBe(NOW);
    expect(storedOne('a').note).toBe('old');

    expect(await commands.setFavourite('a', false)).toBeTrue();
    expect(storedOne('a').favourite).toBeFalse();
  });

  it('is shown on the Home tab without anyone telling it', async () => {
    const overview = TestBed.inject(BrewOverviewStore);
    await storage.storageReady();
    const shown = () =>
      overview
        .overview()
        .recent.find(
          (brew) =>
            brew.config && (brew.config as { uuid: string }).uuid === 'a',
        );
    expect(shown()?.favourite).toBeFalse();

    await commands.setFavourite('a', true);

    expect(shown()?.favourite).toBeTrue();
  });

  it('runs quick writes one after the other, each from what the one before saved', async () => {
    const writes = db.writes('BREWS');

    const both = await Promise.all([
      commands.setFavourite('a', true),
      commands.rate('a', 4, 'nice'),
    ]);

    expect(both).toEqual([true, true]);
    expect(db.writes('BREWS')).toBe(writes + 2);
    expect(storedOne('a').favourite).toBeTrue();
    expect([storedOne('a').rating, storedOne('a').note]).toEqual([4, 'nice']);
  });

  it('stores a new brew and a change right after it, one after the other', async () => {
    const brew = new Brew();
    brew.note = 'new';

    const [added, favourite] = await Promise.all([
      commands.add(brew, { uuid: 'new', unix_timestamp: 1_700_000_100 }),
      commands.setFavourite('new', true),
    ]);

    expect(added.saved).toBeTrue();
    expect(added.entry.config.uuid).toBe('new');
    expect(favourite).toBeTrue();
    expect(storedOne('new').note).toBe('new');
    expect(storedOne('new').favourite).toBeTrue();
    expect(storedOne('new').config.unix_timestamp).toBe(1_700_000_100);
  });

  it('stores an edited brew and a change right after it, one after the other', async () => {
    const edited = storage.getEntryByUUID('a');
    edited.note = 'edited';

    const both = await Promise.all([
      commands.update(edited),
      commands.setFavourite('a', true),
    ]);

    expect(both).toEqual([true, true]);
    expect(storedOne('a').note).toBe('edited');
    expect(storedOne('a').favourite).toBeTrue();
  });

  it('keeps the visualizer id that a brew got while it was edited, and gives it to the edited one', async () => {
    const edited = storage.getEntryByUUID('a');
    edited.note = 'edited';
    await commands.setVisualizerId('a', 'shot-1');

    expect(await commands.update(edited)).toBeTrue();

    expect(storedOne('a').note).toBe('edited');
    expect(storedOne('a').customInformation.visualizer_id).toBe('shot-1');
    expect(edited.customInformation.visualizer_id).toBe('shot-1');
  });

  it('marks the best brew and takes the mark off the former one of its bean with one save', async () => {
    const writes = db.writes('BREWS');

    expect(await commands.setBestBrew('a', true)).toBeTrue();

    expect(db.writes('BREWS')).toBe(writes + 1);
    expect(storedOne('a').best_brew).toBeTrue();
    expect(storedOne('former').best_brew).toBeFalse();
    expect(storedOne('other-bean').best_brew).toBeTrue();
  });

  it('takes the mark off the former one also where a brew is added or edited with it, with one save', async () => {
    const best = Object.assign(new Brew(), {
      bean: storedOne('a').bean,
      best_brew: true,
    });
    let writes = db.writes('BREWS');

    const { entry, saved } = await commands.add(best, {
      uuid: 'new',
      unix_timestamp: 77,
    });

    expect(saved).toBeTrue();
    expect([entry.config.uuid, entry.config.unix_timestamp]).toEqual([
      'new',
      77,
    ]);
    expect(db.writes('BREWS')).toBe(writes + 1);
    expect(storedOne('new').best_brew).toBeTrue();
    expect(storedOne('former').best_brew).toBeFalse();
    expect(storedOne('other-bean').best_brew).toBeTrue();

    const edited = storage.getEntryByUUID('a');
    edited.best_brew = true;
    writes = db.writes('BREWS');
    expect(await commands.update(edited)).toBeTrue();

    expect(db.writes('BREWS')).toBe(writes + 1);
    expect(storedOne('a').best_brew).toBeTrue();
    expect(storedOne('new').best_brew).toBeFalse();
  });

  it('names the brew that is added or edited for the list, also where another loses the mark to it', async () => {
    const named: (string | undefined)[] = [];
    const events = storage
      .attachOnEvent()
      .subscribe(({ uuid }) => named.push(uuid));
    const best = Object.assign(new Brew(), {
      bean: storedOne('a').bean,
      best_brew: true,
    });

    await commands.add(best, { uuid: 'new' });
    const edited = storage.getEntryByUUID('a');
    edited.best_brew = true;
    await commands.update(edited);
    events.unsubscribe();

    expect(named).toEqual(['new', 'a']);
  });

  it('takes the mark from no brew of the bean that the best one of another moves to', async () => {
    const moved = storage.getEntryByUUID('former');
    moved.bean = 'other';

    expect(await commands.update(moved)).toBeTrue();

    expect(storedOne('former').bean).toBe('other');
    expect(storedOne('former').best_brew).toBeTrue();
    expect(storedOne('other-bean').best_brew).toBeTrue();
  });

  it('leaves the mark where it was when the best brew could not be added', async () => {
    db.failingWrites.add('BREWS');
    const best = Object.assign(new Brew(), {
      bean: storedOne('a').bean,
      best_brew: true,
    });

    expect((await commands.add(best)).saved).toBeFalse();

    db.failingWrites.clear();
    expect(storedOne('former').best_brew).toBeTrue();
  });

  it('takes the best brew mark off without touching other brews', async () => {
    expect(await commands.setBestBrew('former', false)).toBeTrue();

    expect(storedOne('former').best_brew).toBeFalse();
    expect(storedOne('a').config.rev).toBe(3);
    expect(storedOne('other-bean').best_brew).toBeTrue();
  });

  it('stores the rating and note, and the visualizer id', async () => {
    expect(await commands.rate('a', 4.5, 'sweet')).toBeTrue();
    expect(await commands.setVisualizerId('a', 'shot-1')).toBeTrue();

    expect(storedOne('a').rating).toBe(4.5);
    expect(storedOne('a').note).toBe('sweet');
    expect(storedOne('a').customInformation.visualizer_id).toBe('shot-1');
  });

  it('stores the cupping and aromas and keeps the rest of the brew', async () => {
    const cupping = { ...new Brew().cupping, body: 7, notes: 'juicy' };
    const flavor = {
      custom_flavors: ['Plum'],
      predefined_flavors: { 4: true },
    };

    expect(await commands.setCupping('a', cupping, flavor)).toBeTrue();
    cupping.body = 1;
    flavor.custom_flavors.push('changed later');

    const a = storedOne('a');
    expect(a.cupping.body).toBe(7);
    expect(a.cupping.notes).toBe('juicy');
    expect(a.cupped_flavor).toEqual({
      custom_flavors: ['Plum'],
      predefined_flavors: { 4: true },
    });
    expect([a.note, a.rating, a.config.rev]).toEqual(['old', 2, 4]);
  });

  describe('cutting a flow profile', () => {
    const path = 'brews/a_flow_profile.json';
    const before = {
      brew_time: 30,
      brew_time_milliseconds: 0,
      brew_beverage_quantity: 40,
      brew_quantity: 0,
    };
    const cut = () =>
      commands.cutFlow('a', path, {
        flowProfile: new BrewFlow(),
        brew_time: 25,
        brew_time_milliseconds: 300,
        brew_beverage_quantity: 36,
      });

    beforeEach(async () => {
      db.values.set('BREWS', [storedBrew('a', { ...before, note: 'old' })]);
      await storage.initializeStorage();
      disk.files.set(path, 'whole');
    });

    it('stores it with the times and weight of the brew', async () => {
      expect(await cut()).toBeTrue();

      expect(storedOne('a').brew_time).toBe(25);
      expect(storedOne('a').brew_time_milliseconds).toBe(300);
      expect(storedOne('a').brew_beverage_quantity).toBe(36);
      expect([...disk.files]).toEqual([[path, JSON.stringify(new BrewFlow())]]);
    });

    it('takes the times and weight back when it cannot take its place', async () => {
      disk.refuses = (action) => action === 'move';

      expect(await cut()).toBeFalse();

      expect(storedOne('a')).toEqual(jasmine.objectContaining(before));
      expect(storedOne('a').note).toBe('old');
      expect([...disk.files]).toEqual([[path, 'whole']]);
    });
  });

  it('stores a repeated brew as a new one', async () => {
    const copy = new Brew();
    copy.bean = 'bean';

    const { entry, saved } = await commands.add(copy);

    expect(saved).toBeTrue();

    expect(stored().length).toBe(4);
    expect(stored()[3].bean).toBe('bean');
    expect(stored()[3].config.uuid).toMatch(/.+/);
    expect(entry.config.uuid).toBe(stored()[3].config.uuid);
  });

  /**
   * An import whose data is stored and that reads it anew only once the
   * returned function is called, as BackupCommands runs it. Until then the
   * brews in memory are the ones from before.
   */
  function startImport(imported: IBrew[]): {
    done: Promise<void>;
    finish: () => void;
  } {
    let finish!: () => void;
    const done = TestBed.inject(StoreHub).reload(async () => {
      db.values.set('BREWS', imported);
      await new Promise<void>((resolve) => (finish = resolve));
      await storage.reinitializeStorage();
    });
    return { done, finish: () => finish() };
  }

  it('waits for a running import and stores the visualizer id in the imported brews', async () => {
    const running = startImport([
      storedBrew('a', { note: 'imported' }),
      storedBrew('imported'),
    ]);

    const uploaded = commands.setVisualizerId('a', 'shot-1');
    await new Promise((resolve) => setTimeout(resolve));
    running.finish();
    await running.done;

    expect(await uploaded).toBeTrue();
    expect(stored().map((brew) => brew.config.uuid)).toEqual(['a', 'imported']);
    expect(storedOne('a').note).toBe('imported');
    expect(storedOne('a').customInformation.visualizer_id).toBe('shot-1');
  });

  it('adds a repeated brew to the imported brews when an import runs', async () => {
    const running = startImport([storedBrew('imported')]);
    const copy = new Brew();
    copy.bean = 'bean';

    const repeated = commands.add(copy);
    await new Promise((resolve) => setTimeout(resolve));
    running.finish();
    await running.done;

    expect((await repeated).saved).toBeTrue();
    expect(stored().length).toBe(2);
    expect(stored()[0].config.uuid).toBe('imported');
    expect(stored()[1].bean).toBe('bean');
  });

  it('stores nothing for a brew that is not stored', async () => {
    const writes = db.writes('BREWS');

    expect(await commands.setFavourite('x', true)).toBeFalse();
    expect(await commands.setBestBrew('x', true)).toBeFalse();
    expect(await commands.rate('x', 1, '')).toBeFalse();

    expect(db.writes('BREWS')).toBe(writes);
  });

  it('leaves the brews as they were when they could not be saved', async () => {
    db.failingWrites.add('BREWS');

    expect(await commands.setFavourite('a', true)).toBeFalse();
    expect(await commands.setBestBrew('a', true)).toBeFalse();
    expect(await commands.rate('a', 5, 'lost')).toBeFalse();
    expect(await commands.setVisualizerId('a', 'lost')).toBeFalse();
    expect(
      await commands.setCupping(
        'a',
        { ...new Brew().cupping, body: 9 },
        { custom_flavors: ['lost'], predefined_flavors: {} },
      ),
    ).toBeFalse();
    expect((await commands.add(new Brew())).saved).toBeFalse();
    const edited = storage.getEntryByUUID('a');
    edited.note = 'lost';
    expect(await commands.update(edited)).toBeFalse();

    const a = storage.getByUUID('a') as IBrew;
    expect([a.favourite, a.best_brew, a.rating, a.note]).toEqual([
      false,
      false,
      2,
      'old',
    ]);
    expect(a.customInformation.visualizer_id).toBeFalsy();
    expect(a.cupping.body).toBe(0);
    expect(a.cupped_flavor.custom_flavors).toEqual([]);
    expect((storage.getByUUID('former') as IBrew).best_brew).toBeTrue();
    expect(storage.getRawEntries().length).toBe(3);
  });

  it('resolves false instead of rejecting when the write throws, and goes on with the next', async () => {
    spyOn(storage, 'applyChanges').and.returnValues(
      Promise.reject(new Error('unexpected')),
      Promise.resolve({ saved: true, added: [] }),
    );

    expect(await commands.setFavourite('a', true)).toBeFalse();
    expect(await commands.setFavourite('a', true)).toBeTrue();
  });
});
