import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AlertController, ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../../assets/i18n/en.json';
import { refreshTextScale } from '../../../../../classes/angular/text-scale';
import { RoastingMachine } from '../../../../../classes/roasting-machine/roasting-machine';
import { PhotoAddComponent } from '../../../../../components/photo-add/photo-add.component';
import { IRoastingMachine } from '../../../../../interfaces/roasting-machine/iRoastingMachine';
import { Announcer } from '../../../../../services/a11y/announcer.service';
import { PHOTO_REFERENCES } from '../../../../../services/attachmentManifest/photo-references';
import { UIAlert } from '../../../../../services/uiAlert';
import { UIAnalytics } from '../../../../../services/uiAnalytics';
import { UIFileHelper } from '../../../../../services/uiFileHelper';
import { UIImage } from '../../../../../services/uiImage';
import { UIRoastingMachineStorage } from '../../../../../services/uiRoastingMachineStorage';
import { UISettingsStorage } from '../../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../../services/uiToast';
import { DeepReadonly } from '../../../../../stores/core/read-only';
import { RoastingMachineStore } from '../../../../../stores/roasting-machines/roasting-machine.store';
import { MemoryDatabase } from '../../../../../test-utils/memory-database';
import { RoastingMachineFormComponent } from '../roasting-machine-form.component';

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
 * The machine form through the machine store into the real storage: one
 * form to add and to edit, the name required, and a failed save that keeps
 * the stored machine as it was.
 */
describe('RoastingMachineFormComponent', () => {
  let db: MemoryDatabase;
  let fixture: ComponentFixture<RoastingMachineFormComponent>;
  let showInfoToast: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let announce: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let closed: jasmine.Spy;
  let deleteInternalFile: jasmine.Spy;

  const stored = () => db.entries<IRoastingMachine>('ROASTING_MACHINES');
  const entry = (uuid: string): DeepReadonly<IRoastingMachine> =>
    TestBed.inject(RoastingMachineStore)
      .entries()
      .find((machine) => machine.config.uuid === uuid);
  const element = () => fixture.nativeElement as HTMLElement;
  const field = (cell: string) =>
    element().querySelector<HTMLInputElement | HTMLTextAreaElement>(
      `app-cell.${cell} .value`,
    );

  async function show(props: Record<string, unknown> = {}): Promise<void> {
    fixture = TestBed.createComponent(RoastingMachineFormComponent);
    for (const [key, value] of Object.entries(props)) {
      fixture.componentRef.setInput(key, value);
    }
    closed = jasmine.createSpy('closed');
    fixture.componentInstance.closed.subscribe(closed);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function type(cell: string, text: string): void {
    const textarea = field(cell);
    textarea.value = text;
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  async function save(): Promise<void> {
    element().querySelector<HTMLElement>('ion-button.save').click();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    db = new MemoryDatabase();
    showInfoToast = jasmine.createSpy('showInfoToast').and.resolveTo();
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    announce = jasmine.createSpy('announce');
    trackEvent = jasmine.createSpy('trackEvent');
    deleteInternalFile = jasmine
      .createSpy('deleteInternalFile')
      .and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        ...db
          .providers()
          .filter(
            (provider) =>
              (provider as { provide?: unknown }).provide !== TranslateService,
          ),
        { provide: UIToast, useValue: { showInfoToast } },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: ModalController, useValue: {} },
        // The real UIImage: it knows the photos of a form by the form's entry.
        { provide: UIFileHelper, useValue: { deleteInternalFile } },
        {
          provide: PHOTO_REFERENCES,
          useValue: {
            isReferenced: (path: string) =>
              stored().some((machine) => machine.attachments.includes(path)),
          },
        },
        { provide: AlertController, useValue: {} },
        { provide: UISettingsStorage, useValue: {} },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: Announcer, useValue: { announce } },
      ],
    });
    TestBed.overrideComponent(RoastingMachineFormComponent, {
      remove: { imports: [PhotoAddComponent] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    db.values.set('ROASTING_MACHINES', [
      storedMachine('nano', {
        name: 'Kaffelogic Nano 7',
        note: 'old',
        attachments: ['a.jpg'],
      }),
    ]);
    await TestBed.inject(UIRoastingMachineStorage).initializeStorage();
    await Promise.resolve();
  });

  it('adds a machine with its name and notes, and closes saved', async () => {
    await show();
    expect(
      element().querySelector('[role="heading"]')?.textContent?.trim(),
    ).toBe('New roasting machine');

    type('name', '  Hottop KN-8828B ');
    type('notes', 'Drum 250 g');
    await save();

    const added = stored().find((machine) => machine.config.uuid !== 'nano');
    expect([added?.name, added?.note, added?.finished]).toEqual([
      'Hottop KN-8828B',
      'Drum 250 g',
      false,
    ]);
    expect(closed).toHaveBeenCalledOnceWith(true);
    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'Roasting machine added',
      false,
    );
    expect(trackEvent).toHaveBeenCalledWith('ROASTING_MACHINE', 'ADD_FINISH');
  });

  it('starts a new machine with the name given and says it was chosen for the roast', async () => {
    await show({ name: 'Hottop', forRoast: true });
    expect(field('name').value).toBe('Hottop');

    await save();

    expect(stored().map((machine) => machine.name)).toContain('Hottop');
    expect(showInfoToast).toHaveBeenCalledOnceWith(
      '“Hottop” added and chosen for this roast.',
      false,
    );
  });

  it('saves nothing without a name, says why at the field and announces it', async () => {
    await show();

    await save();

    expect(stored().length).toBe(1);
    expect(closed).not.toHaveBeenCalled();
    expect(announce).toHaveBeenCalledWith('Please enter a name.');
    expect(element().querySelector('app-cell.name .note')?.textContent).toBe(
      'Please enter a name.',
    );
    expect(field('name').getAttribute('aria-invalid')).toBe('true');

    type('name', 'Gene');
    expect(element().querySelector('app-cell.name .note')).toBeNull();
  });

  it('edits the stored machine and keeps its archive mark and photos', async () => {
    await show({ machine: entry('nano') });
    expect(
      element().querySelector('[role="heading"]')?.textContent?.trim(),
    ).toBe('Edit roasting machine');
    expect(field('name').value).toBe('Kaffelogic Nano 7');
    expect(field('notes').value).toBe('old');

    type('name', 'Nano 7e');
    await save();

    const machine = stored()[0];
    expect([machine.name, machine.note, machine.attachments]).toEqual([
      'Nano 7e',
      'old',
      ['a.jpg'],
    ]);
    expect(machine.config.rev).toBe(1);
    expect(closed).toHaveBeenCalledOnceWith(true);
    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'Roasting machine edited',
      false,
    );
  });

  it('deletes the file of a photo taken off it once it is saved, not before', async () => {
    await show({ machine: entry('nano') });
    // As the photo field does on "Delete photo".
    const { data } = element().querySelector<
      HTMLElement & { data: RoastingMachine }
    >('photo-add');
    data.attachments = [];
    TestBed.inject(UIImage).removePhotoOnSave(data, 'a.jpg');
    expect(deleteInternalFile).not.toHaveBeenCalled();

    await save();

    expect(stored()[0].attachments).toEqual([]);
    expect(deleteInternalFile).toHaveBeenCalledOnceWith('a.jpg');
  });

  it('keeps the stored machine and the form when the save fails', async () => {
    db.failingWrites.add('ROASTING_MACHINES');
    await show({ machine: entry('nano') });

    type('name', 'Lost');
    await save();
    // The storage tells of it after loading its alert; waited for here, so
    // no message of it outlives the test and covers later ones.
    const storageMessage = (
      UIAlert.getInstance() as unknown as { showMessage: jasmine.Spy }
    ).showMessage;
    for (let i = 0; i < 50 && storageMessage.calls.count() === 0; i++) {
      await new Promise((resolve) => setTimeout(resolve));
    }

    expect(storageMessage.calls.count() + showMessage.calls.count()).toBe(1);
    expect(stored()[0].name).toBe('Kaffelogic Nano 7');
    expect(field('name').value).toBe('Lost');
    expect(closed).not.toHaveBeenCalled();
    expect(showInfoToast).not.toHaveBeenCalled();
  });

  it('puts the title below close and save at 200 %, in one line each word', async () => {
    document.documentElement.style.fontSize = '200%';
    refreshTextScale(document);
    try {
      await show();
      const host = element();
      host.style.cssText = 'display:block;width:320px';
      fixture.detectChanges();
      await fixture.whenStable();

      const rows = host.querySelectorAll('ion-header ion-toolbar');
      expect(rows.length).toBe(2);
      const title = rows[1].querySelector<HTMLElement>('[role="heading"]');
      expect(title?.textContent?.trim()).toBe('New roasting machine');
      // "New roasting machine" in at most two lines of 32px text.
      expect(title.getBoundingClientRect().height).toBeLessThan(100);
      expect(
        host.querySelector('ion-header').getBoundingClientRect().height,
      ).toBeLessThan(200);
    } finally {
      document.documentElement.style.fontSize = '';
      refreshTextScale(document);
    }
  });

  it('gives the title a row of its own on a narrow phone at normal text, too', async () => {
    const width = spyOnProperty(window, 'innerWidth').and.returnValue(320);
    await show();
    const rows = () => element().querySelectorAll('ion-header ion-toolbar');
    expect(rows().length).toBe(2);
    expect(rows()[0].querySelector('[role="heading"]')).toBeNull();

    width.and.returnValue(390);
    window.dispatchEvent(new Event('resize'));
    fixture.detectChanges();
    expect(rows().length).toBe(1);
  });

  it('may leave beside the list at once while nothing changed', async () => {
    await show({ machine: entry('nano') });

    expect(await fixture.componentInstance.confirmLeave()).toBeTrue();
  });
});
