import {
  computed,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';

import { IonModalToken, ModalController, NavController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../assets/i18n/en.json';
import { Settings } from '../../../classes/settings/settings';
import { RoastHistoryPage } from '../../../components/roast-history/roast-history.page';
import { GREEN_BEAN_ACTION } from '../../../enums/green-beans/greenBeanAction';
import { IBean } from '../../../interfaces/bean/iBean';
import { IGreenBean } from '../../../interfaces/green-bean/iGreenBean';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UIHelper } from '../../../services/uiHelper';
import { BeanStore } from '../../../stores/beans/bean.store';
import { AppClock } from '../../../stores/core/app-clock';
import { DeepReadonly } from '../../../stores/core/read-only';
import { GreenBeanStore } from '../../../stores/green-beans/green-bean.store';
import { RoastingMachineStore } from '../../../stores/roasting-machines/roasting-machine.store';
import { roastIndex } from '../../../stores/roasts/roast-history-rules';
import { RoastIndexStore } from '../../../stores/roasts/roast-index.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { GreenBeanDetailPage } from '../green-bean-detail.page';
import { GreenBeanMenu } from '../green-bean-menu';

const A = GREEN_BEAN_ACTION;
const NOW = new Date(2026, 11, 17, 12).getTime();

const KENIA = {
  name: 'Kenia',
  finished: false,
  weight: 1000,
  rating: 0,
  attachments: [],
  bean_information: [],
  config: { uuid: 'kenia' },
} as unknown as DeepReadonly<IGreenBean>;

const roasted = (uuid: string, month: number): DeepReadonly<IBean> =>
  ({
    config: { uuid, unix_timestamp: month },
    roastingDate: new Date(2026, month, 3, 10).toISOString(),
    weight: 85,
    bean_roast_information: {
      bean_uuid: 'kenia',
      roaster_machine: '',
      green_bean_weight: 100,
    },
  }) as unknown as DeepReadonly<IBean>;

describe('the details page of a green bean', () => {
  const greenBeans = signal<DeepReadonly<IGreenBean>[]>([KENIA]);
  const beans = signal<DeepReadonly<IBean>[]>([]);
  const hidden = signal<ReadonlySet<string>>(new Set());
  let menu: jasmine.SpyObj<GreenBeanMenu>;
  let nav: jasmine.SpyObj<NavController>;
  let modals: jasmine.SpyObj<ModalController>;
  let uiBeanHelper: jasmine.SpyObj<UIBeanHelper>;

  function configure(modal = false): void {
    greenBeans.set([KENIA]);
    beans.set([roasted('a', 11), roasted('b', 11), roasted('c', 10)]);
    hidden.set(new Set());
    menu = jasmine.createSpyObj<GreenBeanMenu>(
      'GreenBeanMenu',
      { pick: Promise.resolve(undefined), run: Promise.resolve() },
      { hidden },
    );
    nav = jasmine.createSpyObj<NavController>('NavController', {
      navigateForward: Promise.resolve(true),
      navigateBack: Promise.resolve(true),
    });
    modals = jasmine.createSpyObj<ModalController>('ModalController', {
      dismiss: Promise.resolve(true),
    });
    uiBeanHelper = jasmine.createSpyObj<UIBeanHelper>('UIBeanHelper', {
      detailBean: Promise.resolve(),
    });
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTranslateService(),
        { provide: GreenBeanMenu, useValue: menu },
        { provide: GreenBeanStore, useValue: { entries: greenBeans } },
        { provide: BeanStore, useValue: { entries: beans } },
        {
          provide: RoastIndexStore,
          useValue: { index: computed(() => roastIndex(beans())) },
        },
        { provide: NavController, useValue: nav },
        { provide: ModalController, useValue: modals },
        { provide: UIBeanHelper, useValue: uiBeanHelper },
        { provide: UIHelper, useValue: {} },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
        { provide: AppClock, useValue: { today: signal(NOW) } },
        { provide: RoastingMachineStore, useValue: { entries: signal([]) } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ uuid: 'kenia' }) },
          },
        },
        ...(modal ? [{ provide: IonModalToken, useValue: {} }] : []),
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  }

  describe('GreenBeanDetailPage', () => {
    beforeEach(() => configure());

    async function render() {
      const fixture = TestBed.createComponent(GreenBeanDetailPage);
      await fixture.whenStable();
      return {
        fixture,
        page: fixture.componentInstance as unknown as Record<
          string,
          () => Promise<void>
        >,
        element: fixture.nativeElement as HTMLElement,
      };
    }

    it('shows the green bean of its route with Roast as the main button', async () => {
      const { element, page } = await render();
      expect(
        element.querySelector('app-detail-head h2')?.textContent,
      ).toContain('Kenia');
      expect(element.querySelector('ion-footer')?.textContent).toContain(
        'Roast',
      );
      await page['runMain']();
      expect(menu.run.calls.allArgs()).toContain([KENIA, A.TRANSFER_ROAST]);
      await page['edit']();
      expect(menu.run.calls.allArgs()).toContain([KENIA, A.EDIT]);
      const open = spyOn(RoastHistoryPage, 'open').and.resolveTo();
      await page['allRoasts']();
      expect(open).toHaveBeenCalledOnceWith(modals, {
        at: 'green',
        uuid: 'kenia',
      });
    });

    it('opens its sheet without details and editing; deleting leaves the page', async () => {
      const { page } = await render();
      menu.pick.and.resolveTo(A.DELETE);
      menu.run.and.callFake(async (_bean, _role, place) => {
        place?.gone?.();
      });
      await page['more']();
      expect(menu.pick.calls.allArgs()).toEqual([[KENIA, true]]);
      await Promise.resolve();
      expect(nav.navigateBack.calls.allArgs()).toContain([
        '/home/profile/green-beans',
      ]);

      nav.navigateBack.calls.reset();
      menu.pick.and.resolveTo(A.UNARCHIVE);
      await page['more']();
      expect(menu.run.calls.allArgs()).toContain([
        KENIA,
        A.UNARCHIVE,
        {
          gone: undefined,
        },
      ]);
    });

    it('goes back once the green bean is hidden for its deletion', async () => {
      const { fixture } = await render();
      hidden.set(new Set(['kenia']));
      await fixture.whenStable();
      expect(nav.navigateBack.calls.allArgs()).toContain([
        '/home/profile/green-beans',
      ]);
    });
  });
});
