import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { IVessel } from '../../../../interfaces/vessel/iVessel';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { VesselStore } from '../../../../stores/vessels/vessel.store';
import { VesselChooserComponent } from '../../vessel-chooser/vessel-chooser.component';
import { VesselFieldComponent } from '../vessel-field.component';

const vessel = (uuid: string, name: string, weight: number) =>
  ({
    name,
    weight,
    finished: false,
    sort_index: 0,
    config: { uuid, unix_timestamp: 0 },
  }) as IVessel;

describe('VesselFieldComponent', () => {
  let fixture: ComponentFixture<VesselFieldComponent>;
  let result: { data?: string; role: string };
  let create: jasmine.Spy;
  let changed: jasmine.Spy;
  const vessels = signal<IVessel[]>([]);

  const button = () =>
    (fixture.nativeElement as HTMLElement).querySelector('button');
  const shown = () => button().textContent?.replace(/\s+/g, ' ').trim();

  function show(uuid: string): void {
    fixture = TestBed.createComponent(VesselFieldComponent);
    fixture.componentRef.setInput('vessel', uuid);
    fixture.componentRef.setInput('preparationId', 'v60');
    changed = jasmine.createSpy('vesselChange');
    fixture.componentInstance.vessel.subscribe(changed);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  }

  afterEach(() => {
    (fixture.nativeElement as HTMLElement).remove();
  });

  beforeEach(() => {
    vessels.set([vessel('carafe', 'Carafe', 238), vessel('mug', 'Mug', 0)]);
    result = { role: 'cancel' };
    create = jasmine.createSpy('create').and.callFake(() =>
      Promise.resolve({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve(result),
      }),
    );
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: VesselStore, useValue: { entries: vessels } },
        { provide: ModalController, useValue: { create } },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      BREW_DATA_VESSEL: 'Vessel',
      VESSEL: { NONE: 'No vessel' },
      SETTINGS_STEPPER: { UNIT_GRAMS: 'grams' },
    });
    translate.use('en');
  });

  it('shows the name over the empty weight and says both', () => {
    show('carafe');

    expect(shown()).toBe('VesselCarafe238 g');
    expect(button().getAttribute('aria-label')).toBe(
      'Vessel, Carafe, 238 grams',
    );
    expect(button().getAttribute('aria-haspopup')).toBe('dialog');
  });

  it('shows no vessel, and a vessel without weight by its name', () => {
    show('');
    expect(button().getAttribute('aria-label')).toBe('Vessel, No vessel');
    expect(button().querySelector('.none')).not.toBeNull();

    fixture.componentRef.setInput('vessel', 'mug');
    fixture.detectChanges();
    expect(shown()).toBe('VesselMug');
  });

  it('shows a vessel with a weight only by its weight, once', () => {
    vessels.set([vessel('old', '182 g', 182)]);
    show('old');

    expect(shown()).toBe('Vessel182 g');
    expect(button().getAttribute('aria-label')).toBe('Vessel, 182 grams');
  });

  it('shows a change of the vessel in the list at once', () => {
    show('carafe');

    vessels.set([vessel('carafe', 'Hario jug', 240)]);
    fixture.detectChanges();

    expect(shown()).toBe('VesselHario jug240 g');
  });

  it('opens the chooser and takes its choice, the focus back on the field', async () => {
    show('carafe');
    result = { data: 'mug', role: 'choose' };

    button().click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(create.calls.mostRecent().args[0]).toEqual(
      jasmine.objectContaining({
        component: VesselChooserComponent,
        componentProps: { chosen: 'carafe', preparationId: 'v60' },
      }),
    );
    expect(changed).toHaveBeenCalledOnceWith('mug');
    expect(shown()).toBe('VesselMug');
    expect(document.activeElement).toBe(button());
  });

  it('takes "No vessel" and keeps the vessel when closed without a choice', async () => {
    show('carafe');

    button().click();
    await fixture.whenStable();
    expect(changed).not.toHaveBeenCalled();

    result = { data: '', role: 'choose' };
    button().click();
    await fixture.whenStable();
    expect(changed).toHaveBeenCalledOnceWith('');
  });
});
