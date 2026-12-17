import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';

import { IonModalToken, NavController } from '@ionic/angular';

import {
  BULLET,
  GENE,
  machineProviders,
  MachineStores,
  NANO,
  restoreLocale,
  roasted,
  useEnglish,
} from '../../../test-utils/roasting-machine-fixture';
import { RoastHistoryPage } from '../roast-history.page';

describe('RoastHistoryPage', () => {
  afterEach(restoreLocale);

  let stores: MachineStores;
  let dismiss: jasmine.Spy;
  let navigateBack: jasmine.Spy;
  // Read when the page is made: a modal hosts it, or a route.
  let hostModal: object | null;
  let route: object | null;

  function show(at: 'machine' | 'green', uuid: string) {
    const fixture = TestBed.createComponent(RoastHistoryPage);
    fixture.componentRef.setInput('at', at);
    fixture.componentRef.setInput('uuid', uuid);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    const setup = machineProviders(
      [NANO, GENE, BULLET],
      [
        roasted('kenya', 'nano', 12),
        roasted('sidamo', 'nano', 3),
        roasted('kenya', 'gene', 20),
        {
          ...roasted('kenya', 'nano', 1),
          roastingDate: '2026-11-28T10:00:00',
        },
      ],
    );
    stores = setup.stores;
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    stores.modals.create.and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({}),
    });
    navigateBack = jasmine.createSpy('navigateBack').and.resolveTo(true);
    hostModal = null;
    route = null;
    TestBed.configureTestingModule({
      providers: [
        ...setup.providers,
        { provide: NavController, useValue: { navigateBack } },
        { provide: IonModalToken, useFactory: () => hostModal },
        { provide: ActivatedRoute, useFactory: () => route },
      ],
    });
    useEnglish();
  });

  it('opens over the detail and closes on Back', async () => {
    await RoastHistoryPage.open(stores.modals as never, {
      at: 'machine',
      uuid: 'nano',
    });
    expect(stores.modals.create).toHaveBeenCalledWith(
      jasmine.objectContaining({
        id: 'roast-history',
        cssClass: 'bq-detail-modal',
        componentProps: { at: 'machine', uuid: 'nano' },
      }),
    );
  });

  it('names the machine and its roasts, then each month with its roasts, newest first', () => {
    const fixture = show('machine', 'nano');
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.meta')?.textContent).toBe(
      'Kaffelogic Nano 7\u00a0· 3 roasts',
    );
    const component = fixture.componentInstance as unknown as {
      months(): { title: string; rows: unknown[] }[];
    };
    expect(
      component.months().map((month) => [month.title, month.rows.length]),
    ).toEqual([
      ['December 2026', 2],
      ['November 2026', 1],
    ]);
  });

  it('shows the roasts of a green bean, too', () => {
    const fixture = show('green', 'kenya');

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.meta')
        ?.textContent,
    ).toBe('Kenya Kiambu\u00a0· 3 roasts');
  });

  it('closes itself from Back as a modal', () => {
    hostModal = {};
    const fixture = show('machine', 'bullet');
    (stores.modals as unknown as { dismiss: jasmine.Spy }).dismiss = dismiss;

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('ion-button.back')
      ?.click();

    expect(dismiss).toHaveBeenCalledWith(undefined, undefined, 'roast-history');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.meta')
        ?.textContent,
    ).toBe('Aillio Bullet R2\u00a0· 0 roasts');
  });

  it('is a page of its route on a phone, and Back goes up to the detail', () => {
    route = {
      snapshot: {
        data: { at: 'machine', list: '/home/profile/roasting-machines' },
        paramMap: convertToParamMap({ uuid: 'nano' }),
      },
    };
    const fixture = TestBed.createComponent(RoastHistoryPage);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.meta')?.textContent).toBe(
      'Kaffelogic Nano 7\u00a0· 3 roasts',
    );
    element.querySelector<HTMLElement>('ion-button.back')?.click();
    expect(navigateBack).toHaveBeenCalledWith([
      '/home/profile/roasting-machines',
      'nano',
    ]);
  });
});
