import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { RoastingMachine } from '../../../../classes/roasting-machine/roasting-machine';
import { RoastingMachineInformationCardComponent } from '../../../../components/roasting-machine-information-card/roasting-machine-information-card.component';
import { IRoastingMachine } from '../../../../interfaces/roasting-machine/iRoastingMachine';
import { RequiredFields } from '../../../../services/a11y/required-fields.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIImage } from '../../../../services/uiImage';
import { UIRoastingMachineHelper } from '../../../../services/uiRoastingMachineHelper';
import { UIRoastingMachineStorage } from '../../../../services/uiRoastingMachineStorage';
import { UIToast } from '../../../../services/uiToast';
import { RoastingMachineStore } from '../../../../stores/roasting-machines/roasting-machine.store';
import { MemoryDatabase } from '../../../../test-utils/memory-database';
import { RoastingMachineAddComponent } from '../roasting-machine-add/roasting-machine-add.component';
import { RoastingMachineEditComponent } from '../roasting-machine-edit/roasting-machine-edit.component';

function storedMachine(
  uuid: string,
  fields: Partial<IRoastingMachine> = {},
): IRoastingMachine {
  const machine = new RoastingMachine();
  Object.assign(machine, fields);
  machine.config.uuid = uuid;
  machine.config.unix_timestamp = 1_700_000_000;
  return JSON.parse(JSON.stringify(machine)) as IRoastingMachine;
}

/**
 * The writes of the roasting machine forms and card, through the machine
 * store into the real machine storage. A failed save leaves the stored
 * machine and the one in memory as they were, the user gets one message and
 * no success.
 */
describe('Saving roasting machines', () => {
  let db: MemoryDatabase;
  let storage: UIRoastingMachineStorage;
  let showInfoToast: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let report: jasmine.Spy;
  let dismiss: jasmine.Spy;
  let deleteRemovedPhotos: jasmine.Spy;

  const stored = () => db.values.get('ROASTING_MACHINES') as IRoastingMachine[];
  const store = () => TestBed.inject(RoastingMachineStore);
  /** Messages the user got: from the storage and from the caller. */
  const messages = () =>
    (UIAlert.getInstance().showMessage as jasmine.Spy).calls.count() +
    showMessage.calls.count();

  function withMachine<C>(
    component: new () => C,
    uuid: string,
    render = true,
  ): C {
    const fixture = TestBed.createComponent(component);
    fixture.componentRef.setInput(
      'roastingMachine',
      store()
        .entries()
        .find((machine) => machine.config.uuid === uuid),
    );
    if (render) {
      fixture.detectChanges();
    }
    return fixture.componentInstance;
  }

  beforeEach(async () => {
    db = new MemoryDatabase();
    showInfoToast = jasmine.createSpy('showInfoToast');
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    report = jasmine.createSpy('report').and.resolveTo();
    dismiss = jasmine.createSpy('dismiss');
    deleteRemovedPhotos = jasmine
      .createSpy('deleteRemovedPhotos')
      .and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        { provide: UIToast, useValue: { showInfoToast } },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: ModalController, useValue: { dismiss } },
        {
          provide: UIImage,
          useValue: {
            deleteRemovedPhotos,
            deleteAddedPhotos: () => Promise.resolve(),
          },
        },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        { provide: RequiredFields, useValue: { report } },
        { provide: UIRoastingMachineHelper, useValue: {} },
      ],
    });
    // Not rendered: saving does not go through the template.
    for (const component of [
      RoastingMachineAddComponent,
      RoastingMachineEditComponent,
      RoastingMachineInformationCardComponent,
    ]) {
      TestBed.overrideComponent(component, {
        set: { template: '', imports: [] },
      });
    }
    db.values.set('ROASTING_MACHINES', [
      storedMachine('a', { name: 'Gene', note: 'old' }),
      storedMachine('b', { name: 'Behmor', finished: true }),
    ]);
    storage = TestBed.inject(UIRoastingMachineStorage);
    await storage.initializeStorage();
  });

  describe('in the add form', () => {
    function form(): RoastingMachineAddComponent {
      const fixture = TestBed.createComponent(RoastingMachineAddComponent);
      fixture.detectChanges();
      fixture.componentInstance.data.name = 'New';
      return fixture.componentInstance;
    }

    it('stores the machine, tells of it and closes', async () => {
      await form().add();

      expect(stored().map((machine) => machine.name)).toEqual([
        'Gene',
        'Behmor',
        'New',
      ]);
      expect(stored()[2].finished).toBeFalse();
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_ROASTING_MACHINE_ADDED_SUCCESSFULLY',
      );
      expect(dismiss).toHaveBeenCalledOnceWith(
        { dismissed: true },
        undefined,
        RoastingMachineAddComponent.COMPONENT_ID,
      );
    });

    it('stores nothing and asks for the name when it is missing', async () => {
      const add = form();
      add.data.name = '';

      await add.add();

      expect(stored().length).toBe(2);
      expect(report).toHaveBeenCalledTimes(1);
      expect(dismiss).not.toHaveBeenCalled();
    });

    it('stays open with one message when the machine could not be saved', async () => {
      db.failingWrites.add('ROASTING_MACHINES');
      const add = form();

      await add.add();

      expect(stored().length).toBe(2);
      expect(storage.getAllEntries().length).toBe(2);
      expect(store().entries().length).toBe(2);
      expect(messages()).toBe(1);
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(dismiss).not.toHaveBeenCalled();
      expect(add.data.name).toBe('New');
    });
  });

  describe('in the edit form', () => {
    it('edits a copy of the machine and stores it', async () => {
      const edit = withMachine(RoastingMachineEditComponent, 'a');
      edit.data.name = 'Gene v2';

      expect(store().entries()[0].name).toBe('Gene');
      expect(edit.data).toBeInstanceOf(RoastingMachine);

      await edit.edit({ valid: true });

      expect(stored()[0].name).toBe('Gene v2');
      expect(stored()[0].note).toBe('old');
      expect(deleteRemovedPhotos).toHaveBeenCalledOnceWith(edit.data);
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_ROASTING_MACHINE_EDITED_SUCCESSFULLY',
      );
      expect(dismiss).toHaveBeenCalledOnceWith(
        { dismissed: true },
        undefined,
        RoastingMachineEditComponent.COMPONENT_ID,
      );
    });

    it('stores nothing when the form is not valid', async () => {
      const edit = withMachine(RoastingMachineEditComponent, 'a');
      const writes = db.writes('ROASTING_MACHINES');

      await edit.edit({ valid: false });

      expect(db.writes('ROASTING_MACHINES')).toBe(writes);
      expect(report).toHaveBeenCalledTimes(1);
    });

    it('stays open with one message and keeps the photos when the machine could not be saved', async () => {
      const edit = withMachine(RoastingMachineEditComponent, 'a');
      edit.data.name = 'Lost';
      db.failingWrites.add('ROASTING_MACHINES');

      await edit.edit({ valid: true });

      expect(stored()[0].name).toBe('Gene');
      expect(storage.getByUUID('a').name).toBe('Gene');
      expect(store().entries()[0].name).toBe('Gene');
      expect(messages()).toBe(1);
      expect(deleteRemovedPhotos).not.toHaveBeenCalled();
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(dismiss).not.toHaveBeenCalled();
      expect(edit.data.name).toBe('Lost');
    });
  });

  describe('on the card', () => {
    it('archives the machine and tells of it', async () => {
      await withMachine(
        RoastingMachineInformationCardComponent,
        'a',
        false,
      ).archive();

      expect(stored()[0].finished).toBeTrue();
      expect(stored()[0].note).toBe('old');
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_ROASTING_MACHINE_ARCHIVED_SUCCESSFULLY',
      );
    });

    // Before, the card archived the machine in memory, saved it unchecked
    // and told of success also when the save failed.
    it('tells of the failed save only and leaves the machine current', async () => {
      db.failingWrites.add('ROASTING_MACHINES');
      const card = withMachine(
        RoastingMachineInformationCardComponent,
        'a',
        false,
      );

      await card.archive();

      expect(stored()[0].finished).toBeFalse();
      expect(storage.getByUUID('a').finished).toBeFalse();
      expect(card.roastingMachine().finished).toBeFalse();
      expect(store().entries()[0].finished).toBeFalse();
      expect(messages()).toBe(1);
      expect(showInfoToast).not.toHaveBeenCalled();
    });
  });
});
