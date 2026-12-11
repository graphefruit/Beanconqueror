import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationTool } from '../../../../classes/preparation/preparationTool';
import { DeviceIdentityService } from '../../../../services/deviceIdentity/device-identity.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIImage } from '../../../../services/uiImage';
import { UILog } from '../../../../services/uiLog';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UIStorage } from '../../../../services/uiStorage';
import { UIToast } from '../../../../services/uiToast';
import { PreparationEditComponent } from '../preparation-edit.component';

function storedPreparation(_uuid: string, _toolNames: string[]): Preparation {
  const preparation = new Preparation();
  preparation.name = _uuid;
  preparation.config.uuid = _uuid;
  preparation.tools = _toolNames.map((_name) => {
    const tool = new PreparationTool();
    tool.name = _name;
    tool.config.uuid = `${_uuid}-${_name}`;
    return tool;
  });
  return preparation;
}

describe('PreparationEditComponent', () => {
  let disk: Map<string, unknown>;
  let storage: UIPreparationStorage;
  let editPreparationTool: jasmine.Spy;

  beforeEach(async () => {
    editPreparationTool = jasmine.createSpy('editPreparationTool');
    spyOn(UIAlert, 'getInstance').and.returnValue(undefined);
    disk = new Map<string, unknown>([
      [
        'PREPARATION',
        structuredClone([
          storedPreparation('v60', ['Paper filter', 'Kettle']),
          storedPreparation('aeropress', ['Scale']),
        ]),
      ],
    ]);
    // Behaves like IndexedDB: values are copied when written and read.
    const read = (_key: string) =>
      Promise.resolve(structuredClone(disk.get(_key)));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [PreparationEditComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss: () => undefined } },
        { provide: UIPreparationHelper, useValue: { editPreparationTool } },
        { provide: UIAnalytics, useValue: {} },
        { provide: UIImage, useValue: {} },
        { provide: UIToast, useValue: {} },
        { provide: UIFileHelper, useValue: {} },
        {
          provide: UIStorage,
          useValue: {
            get: read,
            getOrFail: read,
            set: (_key: string, _value: unknown) => {
              disk.set(_key, structuredClone(_value));
              return Promise.resolve(true);
            },
          },
        },
        {
          provide: UILog,
          useValue: jasmine.createSpyObj('UILog', ['log', 'info', 'error']),
        },
        {
          provide: DeviceIdentityService,
          useValue: { getDeviceId: () => 'device-a' },
        },
      ],
    });
    storage = TestBed.inject(UIPreparationStorage);
    await storage.initializeStorage();
  });

  /** The edit dialog, opened from the list like the app does. */
  async function open() {
    const fixture = TestBed.createComponent(PreparationEditComponent);
    fixture.componentRef.setInput('preparation', storage.getAllEntries()[0]);
    await fixture.whenStable();
    return fixture;
  }

  const toolNames = (_preparation: { tools: PreparationTool[] }) =>
    _preparation.tools.map((_tool) => _tool.name);

  it('keeps a tool added and then cancelled out of the stored preparation', async () => {
    const form = (await open()).componentInstance;
    form.nextToolName = 'Grinder';
    form.addTool();

    expect(toolNames(form.data())).toEqual([
      'Paper filter',
      'Kettle',
      'Grinder',
    ]);
    form.dismiss();

    expect(toolNames(storage.getByUUID('v60'))).toEqual([
      'Paper filter',
      'Kettle',
    ]);
    expect(toolNames(storage.getAllEntries()[0])).toEqual([
      'Paper filter',
      'Kettle',
    ]);

    // The next save of the collection, for another preparation.
    const other = new Preparation();
    other.initializeByObject(storage.getByUUID('aeropress'));
    other.name = 'AeroPress Go';
    expect(await storage.update(other)).toBeTruthy();

    const [v60, aeropress] = disk.get('PREPARATION') as Preparation[];
    expect(toolNames(v60)).toEqual(['Paper filter', 'Kettle']);
    expect(aeropress.name).toBe('AeroPress Go');
  });

  it('shows the tools as the tool dialog left them', async () => {
    const fixture = await open();
    const chips = () =>
      [
        ...(fixture.nativeElement as HTMLElement).querySelectorAll('ion-chip'),
      ].map((chip) => chip.textContent?.trim());
    expect(chips()).toEqual(['Paper filter', 'Kettle']);

    // The dialog renamed the filter and deleted the kettle.
    const [v60, aeropress] = disk.get('PREPARATION') as Preparation[];
    v60.tools = [{ ...v60.tools[0], name: 'Paper filter 02' }];
    disk.set('PREPARATION', [v60, aeropress]);
    await storage.initializeStorage();
    editPreparationTool.and.resolveTo(true);
    const [filter, kettle] = fixture.componentInstance.data().tools;
    await fixture.componentInstance.editTool(filter);
    await fixture.componentInstance.editTool(kettle);
    await fixture.whenStable();

    expect(chips()).toEqual(['Paper filter 02']);
  });
});
