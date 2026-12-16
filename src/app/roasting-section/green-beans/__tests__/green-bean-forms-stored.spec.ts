import { provideZonelessChangeDetection, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { IGreenBean } from '../../../../interfaces/green-bean/iGreenBean';
import { RequiredFields } from '../../../../services/a11y/required-fields.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIGreenBeanStorage } from '../../../../services/uiGreenBeanStorage';
import { UIImage } from '../../../../services/uiImage';
import { UIToast } from '../../../../services/uiToast';
import { ingestGreenBean } from '../../../../stores/green-beans/green-bean.store';
import { legacyGreenBeanEntry } from '../../../../test-utils/legacy-bean-entries';
import { MemoryDatabase } from '../../../../test-utils/memory-database';
import { GreenBeanAddComponent } from '../green-bean-add/green-bean-add.component';
import { GreenBeanEditComponent } from '../green-bean-edit/green-bean-edit.component';

const NOW = Date.parse('2026-03-01T18:30:00.000Z');

/** What the add form stores for a green bean of which only the name was entered. */
const NEW_GREEN_BEAN: Omit<IGreenBean, 'config'> = {
  name: 'Raw Kenya',
  date: '',
  aromatics: '',
  note: '',
  weight: 0,
  finished: false,
  cost: 0,
  attachments: [],
  url: '',
  ean_article_number: '',
  cupping_points: '',
  decaffeinated: false,
  bean_information: [{ percentage: 100 } as IGreenBean['bean_information'][0]],
  rating: 0,
};

/**
 * What the green bean add and edit forms store today, through the real
 * commands and storage, also for data of older versions. The tabs are left
 * out: what they change is set on the form's green bean, as they do.
 */
describe('What the green bean forms store', () => {
  let db: MemoryDatabase;

  beforeEach(async () => {
    spyOn(Date, 'now').and.returnValue(NOW);
    db = new MemoryDatabase();
    for (const form of [GreenBeanAddComponent, GreenBeanEditComponent]) {
      TestBed.overrideComponent(form as Type<unknown>, {
        set: { template: '', imports: [] },
      });
    }
    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        provideZonelessChangeDetection(),
        { provide: RequiredFields, useValue: {} },
        {
          provide: UIAlert,
          useValue: { showMessage: () => Promise.resolve() },
        },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: UIImage,
          useValue: {
            deleteAddedPhotos: () => Promise.resolve(),
            deleteRemovedPhotos: () => Promise.resolve(),
          },
        },
        {
          provide: UIFileHelper,
          useValue: {
            duplicateInternalFile: (path: string) =>
              Promise.resolve(`copy-${path}`),
          },
        },
        { provide: UIToast, useValue: { showInfoToast: () => undefined } },
        {
          provide: ModalController,
          useValue: { dismiss: () => Promise.resolve(true) },
        },
      ],
    });
    db.values.set('GREEN_BEANS', [legacyGreenBeanEntry()]);
    await TestBed.inject(UIGreenBeanStorage).initializeStorage();
  });

  /** The stored green bean with this uuid, or the one added last. */
  function stored(uuid?: string): Record<string, unknown> {
    const greenBeans = db.values.get('GREEN_BEANS') as IGreenBean[];
    const greenBean = uuid
      ? greenBeans.find((entry) => entry.config.uuid === uuid)
      : greenBeans.at(-1);
    const fields: Record<string, unknown> = { ...greenBean };
    delete fields.config;
    return fields;
  }

  /** The legacy green bean as the green bean store hands it out. */
  const fromStore = () =>
    ingestGreenBean(JSON.stringify(legacyGreenBeanEntry()));

  async function add(template?: IGreenBean) {
    const fixture = TestBed.createComponent(GreenBeanAddComponent);
    if (template) {
      fixture.componentRef.setInput('green_bean_template', template);
    }
    await fixture.componentInstance.ionViewWillEnter();
    return fixture.componentInstance;
  }

  it('stores a green bean of only a name with the defaults and one origin of 100 %', async () => {
    const form = await add();
    form.data.name = 'Raw Kenya';

    await form.addBean();

    expect(stored()).toEqual(NEW_GREEN_BEAN);
  });

  it('repeats a green bean of older data as the store reads it, without date and rating', async () => {
    const form = await add({
      ...fromStore(),
      date: '2026-01-01',
      rating: 4,
      attachments: ['green.jpg'],
    });

    await form.addBean();

    expect(stored()).toEqual({
      ...NEW_GREEN_BEAN,
      weight: '1000',
      cupping_points: '86',
      ean_article_number: '4006381333931',
      // Unlike a bean, a green bean keeps null in number fields and origins.
      cost: null,
      bean_information: [
        { country: 'Kenya', variety: null, percentage: '100' },
      ],
      attachments: ['copy-green.jpg'],
    });
  });

  it('stores an edited green bean of older data as the store reads it', async () => {
    const fixture = TestBed.createComponent(GreenBeanEditComponent);
    fixture.componentRef.setInput('greenBean', fromStore());
    const form = fixture.componentInstance;
    form.data().weight = 900;

    await form.editBean();

    expect(stored('green-bean-0')).toEqual({
      ...NEW_GREEN_BEAN,
      weight: 900,
      cupping_points: '86',
      ean_article_number: '4006381333931',
      // Unlike a bean, a green bean keeps null in number fields and origins.
      cost: null,
      bean_information: [
        { country: 'Kenya', variety: null, percentage: '100' },
      ],
    });
  });
});
