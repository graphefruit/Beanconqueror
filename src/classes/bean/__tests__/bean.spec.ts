import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { BinaryWriter } from '@bufbuild/protobuf/wire';

import { BEAN_SORT_AFTER } from '../../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../../enums/beans/beanSortOrder';
import { BeanProto } from '../../../generated/src/classes/bean/bean';
import { IBean } from '../../../interfaces/bean/iBean';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import { BeanSortFilterHelperService } from '../../../services/beanSortFilterHelper/bean-sort-filter-helper.service';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIHelper } from '../../../services/uiHelper';
import { beanCardValue } from '../../../stores/beans/bean-card-rules';
import { beansByName } from '../../../stores/beans/bean-list-rules';
import { filterRoasters } from '../../../stores/beans/bean-sheet-rules';
import { BeanUsageStore } from '../../../stores/beans/bean-usage.store';
import { ingestBean } from '../../../stores/beans/bean.store';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { Settings } from '../../settings/settings';
import { StorageClass } from '../../storageClass';
import { Bean } from '../bean';

describe('Bean shared protobuf', () => {
  it('preserves half-step roast ratings', () => {
    const bytes = BeanProto.encode({
      name: 'Test bean',
      roast_range: 2.5,
      attachments: [],
      bean_information: [],
      external_images: [],
    }).finish();

    const bean = new Bean();
    bean.initializeBySharedProtoBean(BeanProto.decode(bytes));

    expect(bean.roast_range).toBe(2.5);
  });

  it('reads a legacy integer-encoded roast rating', () => {
    const bytes = new BinaryWriter().uint32(64).uint64(3).finish();

    const bean = new Bean();
    bean.initializeBySharedProtoBean(BeanProto.decode(bytes));

    expect(bean.roast_range).toBe(3);
  });
});

/**
 * A bean as an import of a shared bean stored it before that import was
 * fixed: some fields are set to undefined, which only IndexedDB keeps. Older
 * versions also left null and numbers in text fields.
 */
function ghostBean(): Record<string, unknown> {
  const stored = JSON.parse(JSON.stringify(new Bean())) as Record<
    string,
    unknown
  >;
  return {
    ...stored,
    name: 'Kilimbi Honey',
    config: { uuid: 'ghost', unix_timestamp: 1771446629 },
    bean_roasting_type: 'OMNI',
    cupping_points: undefined,
    decaffeinated: undefined,
    ean_article_number: undefined,
    qr_code: undefined,
    roast: undefined,
    roast_custom: undefined,
    roast_range: undefined,
    roaster: null,
    bean_information: [{ country: 1904 }],
  };
}

describe('Bean stored with fields set to undefined or null', () => {
  let database: MemoryDatabase;
  let storage: UIBeanStorage;

  beforeEach(async () => {
    database = new MemoryDatabase();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        ...database.providers(),
        UIBeanStorage,
        BeanSortFilterHelperService,
        {
          provide: UIHelper,
          useValue: {
            cloneData: <T>(value: T) => StorageClass.cloneData(value),
          },
        },
        { provide: UIBeanHelper, useValue: {} },
        { provide: BeanUsageStore, useValue: {} },
        { provide: ModalController, useValue: {} },
      ],
    });
    database.values.set('BEANS', [ghostBean()]);
    storage = TestBed.inject(UIBeanStorage);
    await storage.initializeStorage();
  });

  it('is read with the defaults for them and not written', () => {
    const [bean] = storage.getAllEntries();

    expect(bean.name).toBe('Kilimbi Honey');
    expect(bean.bean_roasting_type as string).toBe('OMNI');
    expect(bean.roast as string).toBe('UNKNOWN');
    expect(bean.roast_range).toBe(0);
    expect(bean.roast_custom).toBe('');
    expect(bean.decaffeinated).toBeFalse();
    expect(bean.cupping_points).toBe('');
    expect(bean.ean_article_number).toBe('');
    expect(bean.qr_code).toBe('');
    expect(bean.roaster).toBe('');
    expect(bean.bean_information[0].country).toBe('1904');
    expect(database.writes('BEANS')).toBe(0);
  });

  it('is listed with the beans the default filter shows', () => {
    const filter = TestBed.inject(BeanSortFilterHelperService);

    const listed = filter.initializeBeansView(
      'open',
      storage.getAllEntries(),
      '',
      {
        sort_after: BEAN_SORT_AFTER.UNKOWN,
        sort_order: BEAN_SORT_ORDER.UNKOWN,
      },
      new Settings().GET_BEAN_FILTER(),
    );

    expect(listed.map((bean) => bean.name)).toEqual(['Kilimbi Honey']);
  });
});

describe('Bean stored by older versions with null or numbers for text', () => {
  /** Field types as years old stores on a phone hold them. */
  function legacyBean(uuid: string, fields: Record<string, unknown>): string {
    return JSON.stringify({
      ...JSON.parse(JSON.stringify(new Bean())),
      config: { uuid, unix_timestamp: 1500000000 },
      ...fields,
    });
  }

  const stored = [
    legacyBean('a', {
      name: 1904,
      roaster: null,
      note: null,
      aromatics: null,
      cupping_points: 86,
      url: null,
      ean_article_number: null,
      bean_information: [{ country: 1904, variety: null, percentage: 60 }],
    }),
    legacyBean('b', { name: 'Kenia', roaster: 42 }),
    legacyBean('c', { name: 'Brasil', roaster: 'Nord' }),
  ];

  it('reads them as text, null as the empty default', () => {
    const bean = ingestBean(stored[0]);

    expect(bean.name).toBe('1904');
    expect(bean.roaster).toBe('');
    expect(bean.note).toBe('');
    expect(bean.aromatics).toBe('');
    expect(bean.cupping_points).toBe('86');
    expect(bean.url).toBe('');
    expect(bean.ean_article_number).toBe('');
    expect(bean.bean_information).toEqual([
      { country: '1904', percentage: 60 } as IBeanInformation,
    ]);
  });

  it('writes back an origin without fields as it was stored', () => {
    const bean = ingestBean(legacyBean('f', { bean_information: [{}] }));

    expect(JSON.parse(JSON.stringify(bean)).bean_information).toEqual([{}]);
  });

  it('reads an origin stored as null as one without fields, so the card of the bean can show', () => {
    // 8.x left it when the mix of a bean without origins was touched.
    const bean = ingestBean(legacyBean('g', { bean_information: [null] }));

    expect(bean.bean_information as object[]).toEqual([{}]);
    expect(beanCardValue(bean, 'country')).toBeUndefined();
  });

  it('keeps the other stored values as they are', () => {
    const bean = ingestBean(
      legacyBean('d', { weight: 250, finished: true, attachments: ['x.jpg'] }),
    );

    expect(bean.weight).toBe(250);
    expect(bean.finished).toBeTrue();
    expect(bean.attachments).toEqual(['x.jpg']);
  });

  it('lets the roaster filter offer the roasters of all beans', () => {
    expect(filterRoasters(stored.map(ingestBean))).toEqual(['42', 'Nord']);
  });

  it('lets the bean list sort them by name', () => {
    const entries = [...stored, legacyBean('e', { name: null })].map(
      ingestBean,
    );

    expect(beansByName(entries).map((bean) => bean.name)).toEqual([
      '',
      '1904',
      'Brasil',
      'Kenia',
    ]);
  });
});

describe('Bean name of a custom roast', () => {
  function bean(roast: string, roastCustom: string): Bean {
    const entry = new Bean();
    entry.roast = roast as Bean['roast'];
    entry.roast_custom = roastCustom;
    return entry;
  }

  it('is the name entered for the custom roast degree', () => {
    expect(bean('CUSTOM_ROAST', 'Nordic').getCustomRoastName()).toBe('Nordic');
  });

  it('is "-" for a named roast degree', () => {
    expect(bean('CITY_ROAST', 'Nordic').getCustomRoastName()).toBe('-');
  });
});

describe('Bean stored by an older version with other value types', () => {
  function legacyEntry(fields: Record<string, unknown>): IBean {
    const stored = JSON.parse(JSON.stringify(new Bean())) as Record<
      string,
      unknown
    >;
    return { ...stored, ...fields } as unknown as IBean;
  }

  it('keeps any other value of a text field, so a save cannot turn it into "[object Object]"', () => {
    const note = { text: 'Kirsche' };
    const bean = new Bean();

    bean.initializeByObject(legacyEntry({ note }));

    expect(bean.note as unknown).toEqual(note);
  });
});
