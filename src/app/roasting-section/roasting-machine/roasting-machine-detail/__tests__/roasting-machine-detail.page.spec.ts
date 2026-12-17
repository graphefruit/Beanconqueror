import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';

import { NavController } from '@ionic/angular';

import { UIAnalytics } from '../../../../../services/uiAnalytics';
import { UIImage } from '../../../../../services/uiImage';
import {
  BEHMOR,
  GENE,
  machineProviders,
  MachineStores,
  NANO,
  restoreLocale,
  useEnglish,
} from '../../../../../test-utils/roasting-machine-fixture';
import { RoastingMachineFormComponent } from '../../roasting-machine-form/roasting-machine-form.component';
import { RoastingMachineMenu } from '../../roasting-machine-menu';
import { RoastingMachineDetailPage } from '../roasting-machine-detail.page';

describe('RoastingMachineDetailPage', () => {
  afterEach(restoreLocale);

  let stores: MachineStores;
  let navigateBack: jasmine.Spy;
  let navigateForward: jasmine.Spy;
  let menu: jasmine.SpyObj<RoastingMachineMenu>;
  let trackEvent: jasmine.Spy;

  const route = { snapshot: { paramMap: convertToParamMap({}) } };

  function show(uuid: string) {
    route.snapshot.paramMap = convertToParamMap({ uuid });
    const fixture = TestBed.createComponent(RoastingMachineDetailPage);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    const setup = machineProviders([NANO, GENE, BEHMOR]);
    stores = setup.stores;
    navigateBack = jasmine.createSpy('navigateBack').and.resolveTo(true);
    navigateForward = jasmine.createSpy('navigateForward').and.resolveTo(true);
    trackEvent = jasmine.createSpy('trackEvent');
    menu = jasmine.createSpyObj<RoastingMachineMenu>('RoastingMachineMenu', [
      'pick',
      'run',
    ]);
    menu.pick.and.resolveTo('ARCHIVE');
    menu.run.and.callFake((_machine, _role, gone) => {
      gone();
      return Promise.resolve();
    });
    TestBed.configureTestingModule({
      providers: [
        ...setup.providers,
        {
          provide: NavController,
          useValue: { navigateBack, navigateForward },
        },
        { provide: RoastingMachineMenu, useValue: menu },
        { provide: UIImage, useValue: {} },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: ActivatedRoute, useValue: route },
      ],
    });
    useEnglish();
  });

  it('shows the bar of the details over the machine of its route', () => {
    const fixture = show('gene');
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('app-detail-bar .title')?.textContent).toBe(
      'Roasting machine',
    );
    expect(
      element.querySelector('app-detail-bar .edit .word')?.textContent,
    ).toBe('Edit');
    expect(element.querySelector('h1.title')?.textContent).toBe(
      'Gene Café CBR-101',
    );
    fixture.componentInstance.ionViewWillEnter();
    expect(trackEvent).toHaveBeenCalledWith('ROASTING_MACHINE', 'DETAIL');
  });

  it('edits the machine in the form', async () => {
    const open = spyOn(RoastingMachineFormComponent, 'open').and.resolveTo(
      undefined,
    );
    const fixture = show('gene');

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('app-detail-bar .edit')
      ?.click();
    await fixture.whenStable();

    expect(open).toHaveBeenCalledWith(jasmine.anything(), { machine: GENE });
  });

  it('goes back to the list once the machine has left it', async () => {
    const fixture = show('gene');

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('app-detail-bar .more')
      ?.click();
    await fixture.whenStable();

    expect(menu.pick.calls.mostRecent().args).toEqual([GENE, true]);
    expect(navigateBack).toHaveBeenCalledWith(
      '/home/profile/roasting-machines',
    );
  });

  it('takes an archived machine out of the archive and stays', async () => {
    const fixture = show('behmor');

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('ion-button.unarchive')
      ?.click();
    await fixture.whenStable();

    expect(menu.run.calls.mostRecent().args.slice(0, 2)).toEqual([
      BEHMOR,
      'UNARCHIVE',
    ]);
    expect(navigateBack).not.toHaveBeenCalled();
  });

  it('closes once the machine is deleted', async () => {
    const fixture = show('gene');
    stores.machines.set([NANO]);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(navigateBack).toHaveBeenCalled();
  });

  it('opens "All roasts" as the next page in the stack of the profile', () => {
    const fixture = show('nano');

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('ion-item.all')
      ?.click();

    expect(navigateForward).toHaveBeenCalledWith([
      '/home/profile/roasting-machines',
      'nano',
      'roasts',
    ]);
    expect(stores.modals.create).not.toHaveBeenCalled();
  });
});
