import { Component, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { RoastingMachine } from '../../../classes/roasting-machine/roasting-machine';
import { ROASTING_MACHINE_ACTION } from '../../../enums/roasting-machine/roastingMachineAction';
import { IRoastingMachine } from '../../../interfaces/roasting-machine/iRoastingMachine';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIImage } from '../../../services/uiImage';
import { UIRoastingMachineHelper } from '../../../services/uiRoastingMachineHelper';
import { UIToast } from '../../../services/uiToast';
import { BeanStore, ingestBean } from '../../../stores/beans/bean.store';
import { DeepReadonly, freezeInDev } from '../../../stores/core/read-only';
import { DeleteCommands } from '../../../stores/delete-commands';
import { RoastingMachineCommands } from '../../../stores/roasting-machines/roasting-machine-commands';
import { legacyRoastedBeanEntry } from '../../../test-utils/legacy-bean-entries';
import {
  ActionsPopoverComponent,
  PopoverAction,
} from '../../actions-popover/actions-popover.component';
import { AsyncImageComponent } from '../../async-image/async-image.component';
import { RoastingMachineInformationCardComponent } from '../roasting-machine-information-card.component';

function machine(
  fields: Partial<IRoastingMachine> = {},
): DeepReadonly<IRoastingMachine> {
  const entry = new RoastingMachine();
  Object.assign(entry, fields);
  entry.config.uuid = 'gene';
  entry.name = 'Gene Café';
  return freezeInDev(JSON.parse(JSON.stringify(entry)) as IRoastingMachine);
}

/** Showing a photo needs the file system and plays no part here. */
@Component({ selector: 'async-image', template: '' })
class AsyncImageStubComponent {
  public readonly filePath = input<string>();
}

const roasted = (machineUuid: string, weight: number) => ({
  weight,
  bean_roast_information: { roaster_machine: machineUuid },
});

describe('RoastingMachineInformationCardComponent', () => {
  const beans = signal<readonly unknown[]>([]);
  let editRoastingMachine: jasmine.Spy;
  let detailRoastingMachine: jasmine.Spy;
  let viewPhotos: jasmine.Spy;
  let pick: jasmine.Spy;

  beforeEach(() => {
    beans.set([
      roasted('gene', 1000),
      roasted('other', 500),
      roasted('gene', 250.4),
      { weight: 80, bean_roast_information: undefined },
    ]);
    editRoastingMachine = jasmine.createSpy('edit').and.resolveTo();
    detailRoastingMachine = jasmine.createSpy('detail').and.resolveTo();
    viewPhotos = jasmine.createSpy('viewPhotos').and.resolveTo();
    pick = spyOn(ActionsPopoverComponent, 'pick');
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: BeanStore, useValue: { entries: beans } },
        {
          provide: UIRoastingMachineHelper,
          useValue: { editRoastingMachine, detailRoastingMachine },
        },
        { provide: UIImage, useValue: { viewPhotos } },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        ...[
          ModalController,
          RoastingMachineCommands,
          DeleteCommands,
          UIAlert,
          UIToast,
        ].map((provide) => ({ provide, useValue: {} })),
      ],
    });
    TestBed.overrideComponent(RoastingMachineInformationCardComponent, {
      remove: { imports: [AsyncImageComponent] },
      add: { imports: [AsyncImageStubComponent] },
    });
  });

  function render(entry: DeepReadonly<IRoastingMachine>) {
    const fixture = TestBed.createComponent(
      RoastingMachineInformationCardComponent,
    );
    fixture.componentRef.setInput('roastingMachine', entry);
    fixture.detectChanges();
    return fixture;
  }

  const roastColumnSize = (element: HTMLElement) =>
    element.querySelector<HTMLElement & { size?: unknown }>(
      'ion-col.ion-no-padding-right',
    )?.size;

  const texts = (element: HTMLElement) =>
    [...element.querySelectorAll('ion-text')].map((text) =>
      text.textContent?.trim(),
    );

  it('shows the roasts on the machine and follows the beans', () => {
    const fixture = render(machine());
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('[role="heading"]')?.textContent).toBe(
      'Gene Café',
    );
    expect(texts(element)).toEqual(['2', '1,250.4']);
    expect(roastColumnSize(element)).toBe('12');

    beans.set([roasted('gene', 30)]);
    fixture.detectChanges();
    expect(texts(element)).toEqual(['1', '30']);
  });

  it('opens the details on a tap and the edit form on a long press', async () => {
    const entry = machine();
    const card = render(entry).componentInstance;

    await card.show();
    await card.longPressEditRoastingMachine(new Event('long-press'));

    expect(detailRoastingMachine).toHaveBeenCalledOnceWith(entry);
    expect(editRoastingMachine).toHaveBeenCalledOnceWith(entry);
  });

  it('offers archive and photos only where they apply and runs the chosen action', async () => {
    const entry = machine({ attachments: ['a.jpg'] });
    const card = render(entry).componentInstance;
    const offered = () =>
      (pick.calls.mostRecent().args[1] as { items: PopoverAction[] }).items
        .filter((item) => item.visible !== false)
        .map((item) => item.role);

    pick.and.resolveTo(ROASTING_MACHINE_ACTION.PHOTO_GALLERY);
    await card.showActions(new Event('click'));
    expect(offered()).toEqual([
      'DETAIL',
      'EDIT',
      'ARCHIVE',
      'PHOTO_GALLERY',
      'DELETE',
    ]);
    const photos = viewPhotos.calls.mostRecent().args[0] as RoastingMachine;
    expect(photos).toBeInstanceOf(RoastingMachine);
    expect(photos.attachments).toEqual(['a.jpg']);

    pick.and.resolveTo(ROASTING_MACHINE_ACTION.EDIT);
    await card.showActions(new Event('click'));
    expect(editRoastingMachine).toHaveBeenCalledOnceWith(entry);

    pick.and.resolveTo(ROASTING_MACHINE_ACTION.DETAIL);
    await card.showActions(new Event('click'));
    expect(detailRoastingMachine).toHaveBeenCalledOnceWith(entry);

    const archived = render(machine({ finished: true })).componentInstance;
    pick.and.resolveTo(undefined);
    await archived.showActions(new Event('click'));
    expect(offered()).toEqual(['DETAIL', 'EDIT', 'DELETE']);

    // A damaged flag from an old backup lists the machine as current.
    const damaged = render(
      machine({ finished: 'true' as unknown as boolean }),
    ).componentInstance;
    await damaged.showActions(new Event('click'));
    expect(offered()).toContain('ARCHIVE');
  });

  it('shows the first photo next to the roasts and opens the photos from it', async () => {
    const fixture = render(machine({ attachments: ['a.jpg', 'b.jpg'] }));
    const element = fixture.nativeElement as HTMLElement;

    expect(roastColumnSize(element)).toBe('9');
    expect(element.querySelector('async-image')).not.toBeNull();

    await fixture.componentInstance.showPhoto(new Event('click'));
    expect(viewPhotos).toHaveBeenCalledTimes(1);
  });

  describe('with older data', () => {
    let roasts = 0;
    /** A bean roasted on `machineUuid` as the bean store reads it. */
    const stored = (
      machineUuid: string | null,
      fields: Record<string, unknown> = {},
    ) => {
      const entry = legacyRoastedBeanEntry('green');
      entry.config.uuid = `roast-${++roasts}`;
      entry.bean_roast_information.roaster_machine = machineUuid;
      Object.assign(entry, fields);
      return ingestBean(JSON.stringify(entry));
    };

    it('counts each frozen portion and the empty rest of the bag, and adds up their roasted weight', () => {
      beans.set([
        stored('gene', { frozenGroupId: 'bag', weight: 78 }),
        stored('gene', { frozenGroupId: 'bag', weight: 78 }),
        stored('gene', { frozenGroupId: 'bag', weight: 39 }),
        stored('gene', { weight: 0 }),
      ]);
      const element = render(machine()).nativeElement as HTMLElement;

      expect(texts(element)).toEqual(['4', '195']);
    });

    it('reads a roasted weight stored as text and leaves out beans of a deleted machine', () => {
      beans.set([stored('gene'), stored(''), stored(null), stored('deleted')]);
      const element = render(machine()).nativeElement as HTMLElement;

      expect(texts(element)).toEqual(['1', '250']);
    });
  });
});
