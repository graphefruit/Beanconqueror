import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { Vessel } from '../../../../classes/vessel/vessel';
import { IVessel } from '../../../../interfaces/vessel/iVessel';
import { RequiredFields } from '../../../../services/a11y/required-fields.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIToast } from '../../../../services/uiToast';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { VesselCommands } from '../../../../stores/vessels/vessel-commands';
import { VesselFormComponent } from '../vessel-form.component';

function carafe(weight = 238): DeepReadonly<IVessel> {
  const vessel = Object.assign(new Vessel(), { name: 'Carafe', weight });
  vessel.config.uuid = 'v1';
  return JSON.parse(JSON.stringify(vessel)) as IVessel;
}

/** What the tests reach of the form beyond its template. */
interface FormView {
  draft: {
    (): { name: string; weight: string };
    set(draft: { name: string; weight: string }): void;
  };
  title(): string;
  applies(): string;
  save(): Promise<void>;
}

describe('VesselFormComponent', () => {
  let fixture: ComponentFixture<VesselFormComponent>;
  let commands: jasmine.SpyObj<VesselCommands>;
  let report: jasmine.Spy;
  let showInfoToast: jasmine.Spy;
  let closed: jasmine.Spy;
  const usage = signal(new Map<string, object>());

  const form = () => fixture.componentInstance as unknown as FormView;
  const element = () => fixture.nativeElement as HTMLElement;

  function show(vessel?: DeepReadonly<IVessel>): void {
    fixture = TestBed.createComponent(VesselFormComponent);
    fixture.componentRef.setInput('vessel', vessel);
    closed = jasmine.createSpy('closed');
    fixture.componentInstance.closed.subscribe(closed);
    fixture.detectChanges();
  }

  beforeEach(() => {
    usage.set(new Map());
    commands = jasmine.createSpyObj<VesselCommands>('VesselCommands', [
      'add',
      'edit',
    ]);
    commands.add.and.resolveTo('new');
    commands.edit.and.resolveTo(true);
    report = jasmine.createSpy('report').and.resolveTo();
    showInfoToast = jasmine.createSpy('showInfoToast').and.resolveTo();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: VesselCommands, useValue: commands },
        { provide: BrewUsageStore, useValue: { byVessel: usage } },
        { provide: RequiredFields, useValue: { report } },
        { provide: UIToast, useValue: { showInfoToast } },
        {
          provide: UIAlert,
          useValue: { showMessage: () => Promise.resolve() },
        },
        { provide: ModalController, useValue: {} },
      ],
    });
    TestBed.overrideComponent(VesselFormComponent, {
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      VESSEL: {
        APPLIES_ONE: 'Applies to the 1 brew with this vessel.',
        APPLIES_OTHER: 'Applies to all {{count}} brews with this vessel.',
      },
    });
    translate.use('en');
  });

  it('adds a vessel with its empty weight, a decimal comma as a point', async () => {
    show();
    expect(form().title()).toBe('VESSEL.FORM_NEW');
    expect(form().applies()).toBe('');
    form().draft.set({ name: '  Glass ', weight: '182,5' });

    await form().save();

    expect(commands.add.calls.allArgs()).toEqual([
      [{ name: 'Glass', weight: 182.5 }],
    ]);
    expect(showInfoToast).toHaveBeenCalledOnceWith('VESSEL.TOAST_ADDED');
    expect(closed).toHaveBeenCalledOnceWith(true);
  });

  it('says that a change applies to every brew with the vessel and saves it', async () => {
    usage.set(new Map([['v1', { brews: 312 }]]));
    show(carafe());
    fixture.detectChanges();

    expect(form().title()).toBe('VESSEL.FORM_EDIT');
    expect(form().draft()).toEqual({ name: 'Carafe', weight: '238' });
    expect(element().querySelector('.applies')?.textContent).toBe(
      'Applies to all 312 brews with this vessel.',
    );
    form().draft.set({ name: 'Carafe', weight: 'no number' });

    await form().save();

    expect(commands.edit.calls.allArgs()).toEqual([
      ['v1', { name: 'Carafe', weight: 0 }],
    ]);
    expect(showInfoToast).toHaveBeenCalledOnceWith('VESSEL.TOAST_EDITED');
  });

  it('names the one brew, and starts without a weight of 0', () => {
    usage.set(new Map([['v1', { brews: 1 }]]));
    show(carafe(0));

    expect(form().applies()).toBe('Applies to the 1 brew with this vessel.');
    expect(form().draft().weight).toBe('');
  });

  it('saves nothing without a name and says so', async () => {
    show();
    form().draft.set({ name: '   ', weight: '100' });

    await form().save();

    expect(report).toHaveBeenCalledTimes(1);
    expect(commands.add.calls.count()).toBe(0);
    expect(closed).not.toHaveBeenCalled();
  });

  it('stays open when the vessel could not be saved', async () => {
    commands.add.and.resolveTo(undefined);
    show();
    form().draft.set({ name: 'Glass', weight: '' });

    await form().save();

    expect(closed).not.toHaveBeenCalled();
  });
});
