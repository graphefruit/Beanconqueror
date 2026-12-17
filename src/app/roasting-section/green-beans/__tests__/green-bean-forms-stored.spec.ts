import { TestBed } from '@angular/core/testing';

import { IGreenBean } from '../../../../interfaces/green-bean/iGreenBean';
import { UIGreenBeanStorage } from '../../../../services/uiGreenBeanStorage';
import { ingestGreenBean } from '../../../../stores/green-beans/green-bean.store';
import { BeanFormHarness } from '../../../../test-utils/bean-form-harness';
import { legacyGreenBeanEntry } from '../../../../test-utils/legacy-bean-entries';
import { MemoryDatabase } from '../../../../test-utils/memory-database';
import { BeanFormComponent } from '../../../beans/bean-form/bean-form.component';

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
    const harness = new BeanFormHarness();
    harness.withoutTemplate(BeanFormComponent);
    TestBed.configureTestingModule({
      providers: [...db.providers(), ...harness.providers()],
    });
    db.values.set('GREEN_BEANS', [legacyGreenBeanEntry()]);
    await TestBed.inject(UIGreenBeanStorage).initializeStorage();
  });

  /** The stored green bean with this uuid, or the one added last. */
  function stored(uuid?: string): Record<string, unknown> {
    const fields: Record<string, unknown> = {
      ...db.entry<IGreenBean>('GREEN_BEANS', uuid),
    };
    delete fields.config;
    return fields;
  }

  /** The legacy green bean as the green bean store hands it out. */
  const fromStore = () =>
    ingestGreenBean(JSON.stringify(legacyGreenBeanEntry()));

  /** Opens the page of a new green bean, enters `entered` as its fields do, and saves. */
  async function add(
    template?: IGreenBean,
    entered: Partial<IGreenBean> = {},
  ): Promise<void> {
    const fixture = TestBed.createComponent(BeanFormComponent);
    fixture.componentRef.setInput('kind', 'green');
    if (template) {
      fixture.componentRef.setInput('greenTemplate', template);
    }
    const form = fixture.componentInstance;
    await form.ionViewWillEnter();
    form.draft.update((draft) => ({ ...draft, ...entered }));
    await form.save();
  }

  /** Opens the page for the stored `entry`, enters `entered` and saves. */
  async function edit(
    entry: IGreenBean,
    entered: Partial<IGreenBean>,
  ): Promise<void> {
    const fixture = TestBed.createComponent(BeanFormComponent);
    fixture.componentRef.setInput('kind', 'green');
    fixture.componentRef.setInput('greenBean', entry);
    const form = fixture.componentInstance;
    await form.ionViewWillEnter();
    form.draft.update((draft) => ({ ...draft, ...entered }));
    await form.save();
  }

  it('stores a green bean of only a name with the defaults and one origin of 100 %', async () => {
    await add(undefined, { name: 'Raw Kenya' });

    expect(stored()).toEqual(NEW_GREEN_BEAN);
  });

  it('repeats a green bean of older data as the store reads it, without date and rating', async () => {
    await add({
      ...fromStore(),
      date: '2026-01-01',
      rating: 4,
      attachments: ['green.jpg'],
    });

    expect(stored()).toEqual({
      ...NEW_GREEN_BEAN,
      // Read as numbers once, when the green bean is read.
      weight: 1000,
      cupping_points: '86',
      ean_article_number: '4006381333931',
      // Unlike a bean, a green bean keeps null in its origins.
      bean_information: [
        { country: 'Kenya', variety: null, percentage: '100' },
      ],
      attachments: ['copy-green.jpg'],
    });
  });

  it('stores an edited green bean of older data as the store reads it', async () => {
    await edit(fromStore(), { weight: 900 });

    expect(stored('green-bean-0')).toEqual({
      ...NEW_GREEN_BEAN,
      weight: 900,
      cupping_points: '86',
      ean_article_number: '4006381333931',
      // The cost stored as null is read as 0; the origins keep null.
      bean_information: [
        { country: 'Kenya', variety: null, percentage: '100' },
      ],
    });
  });
});
