import { TestBed } from '@angular/core/testing';

import { GreenBean } from '../../../classes/green-bean/green-bean';
import { IGreenBean } from '../../../interfaces/green-bean/iGreenBean';
import { UIGreenBeanStorage } from '../../../services/uiGreenBeanStorage';
import { FakeStoreSource } from '../../core/__tests__/fake-store-source';
import {
  GreenBeanStore,
  ingestGreenBean,
  toLegacyGreenBean,
} from '../green-bean.store';

describe('ingestGreenBean', () => {
  it('fills in what an older stored green bean does not have, like the green bean storage', () => {
    const older = { name: 'Old', config: { uuid: 'a', unix_timestamp: 1 } };

    const greenBean = ingestGreenBean(JSON.stringify(older));

    expect(greenBean).not.toBeInstanceOf(GreenBean);
    expect(greenBean).toEqual({
      name: 'Old',
      note: '',
      date: '',
      config: { uuid: 'a', unix_timestamp: 1 },
      aromatics: '',
      weight: 0,
      finished: false,
      cost: 0,
      attachments: [],
      decaffeinated: false,
      cupping_points: '',
      bean_information: [],
      url: '',
      ean_article_number: '',
      rating: 0,
    } as IGreenBean);
  });
});

describe('toLegacyGreenBean', () => {
  it('hands legacy code a green bean it can change without changing the entry', () => {
    const entry = Object.freeze(
      ingestGreenBean(
        JSON.stringify({ name: 'Entry', attachments: ['a.jpg'] }),
      ),
    );

    const greenBean = toLegacyGreenBean(entry);
    greenBean.attachments.push('b.jpg');
    greenBean.name = 'Changed';

    expect(greenBean).toBeInstanceOf(GreenBean);
    expect(entry.name).toBe('Entry');
    expect(entry.attachments).toEqual(['a.jpg']);
  });
});

describe('GreenBeanStore', () => {
  let source: FakeStoreSource;

  beforeEach(() => {
    source = new FakeStoreSource();
    TestBed.configureTestingModule({
      providers: [{ provide: UIGreenBeanStorage, useValue: source }],
    });
  });

  it('reads the stored green beans and saves a change as a green bean', async () => {
    const store = TestBed.inject(GreenBeanStore);
    await source.load([{ name: 'One', config: { uuid: 'g1' } }]);

    expect(store.entries().map((greenBean) => greenBean.name)).toEqual(['One']);

    const saved = await store.update('g1', (greenBean) => {
      greenBean.finished = true;
    });

    expect(saved).toBeTrue();
    expect(store.entries()[0].finished).toBeTrue();
  });
});
