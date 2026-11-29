import { TestBed } from '@angular/core/testing';

import { Brew } from '../../../classes/brew/brew';
import { BrewOfRowPipe } from '../../../pipes/brew/brewOfRow';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIMillStorage } from '../../../services/uiMillStorage';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { FakeStoreSource } from '../../core/__tests__/fake-store-source';
import { StoreHub } from '../../core/store-hub';
import { BrewListStore } from '../brew-list.store';

function storedBrew(uuid: string, bean = 'bean') {
  return {
    bean,
    mill: 'mill',
    method_of_preparation: 'prep',
    config: { uuid, unix_timestamp: 1 },
  };
}

describe('BrewListStore', () => {
  let brews: FakeStoreSource;
  let beans: FakeStoreSource;

  beforeEach(async () => {
    brews = new FakeStoreSource();
    beans = new FakeStoreSource();
    const mills = new FakeStoreSource();
    const preparations = new FakeStoreSource();
    TestBed.configureTestingModule({
      providers: [
        { provide: UIBrewStorage, useValue: brews },
        { provide: UIBeanStorage, useValue: beans },
        { provide: UIMillStorage, useValue: mills },
        { provide: UIPreparationStorage, useValue: preparations },
      ],
    });
    await beans.load([
      { name: 'Open', config: { uuid: 'bean' }, finished: false },
      { name: 'Done', config: { uuid: 'done' }, finished: true },
    ]);
    await mills.load([{ name: 'Mill', config: { uuid: 'mill' } }]);
    await preparations.load([{ name: 'V60', config: { uuid: 'prep' } }]);
  });

  const uuids = (rows: readonly { uuid: string }[]) =>
    rows.map((row) => row.uuid);

  it('is empty until the brews are read, then follows them and the beans', async () => {
    const store = TestBed.inject(BrewListStore);
    expect(store.rows()).toEqual([]);

    await brews.load([storedBrew('a'), storedBrew('b', 'done')]);

    expect(uuids(store.segments().open)).toEqual(['a']);
    expect(uuids(store.segments().archive)).toEqual(['b']);

    brews.change([storedBrew('a'), storedBrew('b', 'done'), storedBrew('c')]);
    expect(uuids(store.segments().open)).toEqual(['a', 'c']);

    beans.change([{ name: 'Open', config: { uuid: 'bean' }, finished: true }]);
    expect(uuids(store.segments().open)).toEqual(['b']);
    expect(store.segments().count).toEqual({ open: 1, archive: 2 });
  });

  it('builds no brew instance for the rows', async () => {
    const store = TestBed.inject(BrewListStore);
    const instances = spyOn(Brew.prototype, 'initializeByObject');

    await brews.load(
      Array.from({ length: 1000 }, (_v, i) => storedBrew(String(i))),
    );

    expect(store.segments().open.length).toBe(1000);
    expect(instances).not.toHaveBeenCalled();
  });

  it('keeps its rows while the stores reload', async () => {
    const store = TestBed.inject(BrewListStore);
    await brews.load([storedBrew('a')]);
    const shown = store.rows();
    let finish!: () => void;
    const reload = TestBed.inject(StoreHub).reload(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );

    brews.change([]);

    expect(store.rows()).toBe(shown);
    finish();
    await reload;
    expect(store.rows()).toEqual([]);
  });
});

describe('BrewOfRowPipe', () => {
  it('builds the brew of a row once per stored entry, from a copy', () => {
    const pipe = new BrewOfRowPipe();
    const entry = storedBrew('a');
    const row = { raw: entry } as never;

    const brew = pipe.transform(row);
    brew.bean = 'changed';

    expect(brew).toBeInstanceOf(Brew);
    expect(pipe.transform({ raw: entry } as never)).toBe(brew);
    expect(entry.bean).toBe('bean');
    expect(pipe.transform({ raw: storedBrew('a') } as never)).not.toBe(brew);
  });
});
