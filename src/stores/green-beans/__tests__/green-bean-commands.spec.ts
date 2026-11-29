import { TestBed } from '@angular/core/testing';

import { GreenBean } from '../../../classes/green-bean/green-bean';
import { IGreenBean } from '../../../interfaces/green-bean/iGreenBean';
import { UIGreenBeanStorage } from '../../../services/uiGreenBeanStorage';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { GreenBeanCommands } from '../green-bean-commands';
import { GreenBeanStore } from '../green-bean.store';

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

  const stored = () => db.values.get('GREEN_BEANS') as IGreenBean[];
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

  it('stores nothing for a green bean that is not stored', async () => {
    const writes = db.writes('GREEN_BEANS');

    expect(await commands.archive('x')).toBeFalse();

    expect(db.writes('GREEN_BEANS')).toBe(writes);
  });

  it('leaves the green bean current when it could not be saved', async () => {
    db.failingWrites.add('GREEN_BEANS');

    expect(await commands.archive('a')).toBeFalse();

    expect(storage.getByUUID('a').finished).toBeFalse();
    expect(storedOne('a').finished).toBeFalse();
    expect(TestBed.inject(GreenBeanStore).entries()[0].finished).toBeFalse();
  });
});
