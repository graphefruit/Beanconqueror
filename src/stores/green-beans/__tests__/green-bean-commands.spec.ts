import { TestBed } from '@angular/core/testing';

import { GreenBean } from '../../../classes/green-bean/green-bean';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import { IGreenBean } from '../../../interfaces/green-bean/iGreenBean';
import { UIGreenBeanStorage } from '../../../services/uiGreenBeanStorage';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { GreenBeanCommands } from '../green-bean-commands';
import { GreenBeanStore, toLegacyGreenBean } from '../green-bean.store';

function storedGreenBean(
  uuid: string,
  fields: Partial<IGreenBean> = {},
): IGreenBean {
  const greenBean = new GreenBean();
  Object.assign(greenBean, fields);
  greenBean.config.uuid = uuid;
  greenBean.config.unix_timestamp = 1_700_000_000;
  greenBean.config.rev = 3;
  return JSON.parse(JSON.stringify(greenBean)) as IGreenBean;
}

describe('GreenBeanCommands', () => {
  let db: MemoryDatabase;
  let storage: UIGreenBeanStorage;
  let commands: GreenBeanCommands;

  const stored = () => db.entries<IGreenBean>('GREEN_BEANS');
  const storedOne = (uuid: string) =>
    stored().find((greenBean) => greenBean.config.uuid === uuid);

  beforeEach(async () => {
    db = new MemoryDatabase();
    TestBed.configureTestingModule({ providers: db.providers() });
    db.values.set('GREEN_BEANS', [
      storedGreenBean('a', { name: 'Brazil', note: 'kept' }),
      storedGreenBean('b', { name: 'Sumatra', finished: true }),
    ]);
    storage = TestBed.inject(UIGreenBeanStorage);
    await storage.initializeStorage();
    commands = TestBed.inject(GreenBeanCommands);
    // The store has read the collection.
    await Promise.resolve();
    expect(TestBed.inject(GreenBeanStore).entries().length).toBe(2);
  });

  it('adds a green bean with a uuid and time of its own, with one save', async () => {
    const greenBean = new GreenBean();
    greenBean.name = 'New';
    const writes = db.writes('GREEN_BEANS');

    expect(await commands.add(greenBean)).toBeTrue();

    expect(db.writes('GREEN_BEANS')).toBe(writes + 1);
    const added = stored()[2];
    expect(added.name).toBe('New');
    expect(added.config.uuid).toMatch(/.+/);
    expect(greenBean.config.uuid).toBe('');
  });

  it('stores the fields of the form with one save and counts the change up', async () => {
    const form = toLegacyGreenBean(storedOne('a'));
    form.name = 'Brazil Cerrado';
    form.note = 'changed';
    form.bean_information = [{ country: 'Brazil' } as IBeanInformation];
    form.config.unix_timestamp = 1;
    const writes = db.writes('GREEN_BEANS');

    expect(await commands.edit('a', form)).toBeTrue();

    expect(db.writes('GREEN_BEANS')).toBe(writes + 1);
    const greenBean = storedOne('a');
    expect([
      greenBean.name,
      greenBean.note,
      greenBean.bean_information,
    ]).toEqual([
      'Brazil Cerrado',
      'changed',
      [{ country: 'Brazil' } as IBeanInformation],
    ]);
    expect(greenBean.config.rev).toBe(4);
    expect(greenBean.config.unix_timestamp).toBe(1_700_000_000);
    expect(storedOne('b').name).toBe('Sumatra');
  });

  it('writes only the given fields, keeping a change made since the form opened', async () => {
    await commands.archive('a');

    expect(await commands.edit('a', { name: 'Brazil 2' })).toBeTrue();

    expect(storedOne('a').name).toBe('Brazil 2');
    expect(storedOne('a').finished).toBeTrue();
    expect(storedOne('a').note).toBe('kept');
  });

  it('archives a green bean with one save and counts the change up', async () => {
    const writes = db.writes('GREEN_BEANS');

    expect(await commands.archive('a')).toBeTrue();

    expect(db.writes('GREEN_BEANS')).toBe(writes + 1);
    const greenBean = storedOne('a');
    expect(greenBean.finished).toBeTrue();
    expect(greenBean.note).toBe('kept');
    expect(greenBean.config.rev).toBe(4);
    expect(storage.getByUUID('a').finished).toBeTrue();
  });

  it('takes an archived green bean back with one save, keeping its fields', async () => {
    const writes = db.writes('GREEN_BEANS');

    expect(await commands.unarchive('b')).toBeTrue();

    expect(db.writes('GREEN_BEANS')).toBe(writes + 1);
    const greenBean = storedOne('b');
    expect(greenBean.finished).toBeFalse();
    expect(greenBean.name).toBe('Sumatra');
    expect(greenBean.config.rev).toBe(4);
    expect(storage.getByUUID('b').finished).toBeFalse();
  });

  it('stores nothing for a green bean that is not stored', async () => {
    const writes = db.writes('GREEN_BEANS');

    const form = new GreenBean();
    form.config.uuid = 'x';

    expect(await commands.archive('x')).toBeFalse();
    expect(await commands.unarchive('x')).toBeFalse();
    expect(await commands.edit('x', form)).toBeFalse();

    expect(db.writes('GREEN_BEANS')).toBe(writes);
  });

  it('leaves the green bean current when it could not be saved', async () => {
    db.failingWrites.add('GREEN_BEANS');
    const form = toLegacyGreenBean(storedOne('a'));
    form.name = 'Lost';

    expect(await commands.archive('a')).toBeFalse();
    expect(await commands.unarchive('b')).toBeFalse();
    expect(await commands.edit('x', form)).toBeFalse();
    expect(await commands.add(new GreenBean())).toBeFalse();
    expect(storedOne('b').finished).toBeTrue();

    expect(storage.getByUUID('a').finished).toBeFalse();
    expect(storedOne('a').finished).toBeFalse();
    expect(TestBed.inject(GreenBeanStore).entries()[0].finished).toBeFalse();
    expect(storage.getByUUID('a').name).toBe('Brazil');
    expect(stored().length).toBe(2);
  });
});
