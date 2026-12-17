import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { RoastingMachine } from '../../../../../classes/roasting-machine/roasting-machine';
import { IRoastingMachine } from '../../../../../interfaces/roasting-machine/iRoastingMachine';
import {
  DeepReadonly,
  freezeInDev,
} from '../../../../../stores/core/read-only';
import { RoastingMachineStore } from '../../../../../stores/roasting-machines/roasting-machine.store';
import { RoastingMachineModalSelectComponent } from '../roasting-machine-modal-select.component';

function machine(
  name: string,
  finished = false,
): DeepReadonly<IRoastingMachine> {
  const entry = new RoastingMachine();
  entry.name = name;
  entry.finished = finished;
  entry.config.uuid = name.toLowerCase();
  return freezeInDev(JSON.parse(JSON.stringify(entry)) as IRoastingMachine);
}

describe('RoastingMachineModalSelectComponent', () => {
  const entries = signal<readonly DeepReadonly<IRoastingMachine>[]>([]);
  let dismiss: jasmine.Spy;

  beforeEach(() => {
    // Stored in this order, which is not the order by name.
    entries.set([machine('Gene'), machine('Aillio'), machine('Behmor', true)]);
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    TestBed.configureTestingModule({
      imports: [RoastingMachineModalSelectComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss } },
        { provide: RoastingMachineStore, useValue: { entries } },
      ],
    });
  });

  async function render(inputs: {
    multiple?: boolean;
    selectedValues?: string[];
    showFinished?: boolean;
  }) {
    const fixture = TestBed.createComponent(
      RoastingMachineModalSelectComponent,
    );
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
    return fixture;
  }

  const labels = (element: HTMLElement) =>
    [...element.querySelectorAll('.choice-label')].map((label) =>
      label.textContent?.trim(),
    );

  it('lists the current machines in stored order, following the store', async () => {
    const fixture = await render({ selectedValues: ['aillio'] });
    const element = fixture.nativeElement as HTMLElement;

    expect(labels(element)).toEqual(['Gene', 'Aillio']);
    expect(element.querySelectorAll('ion-radio').length).toBe(2);
    expect(fixture.componentInstance.radioSelection()).toBe('aillio');

    entries.set([machine('Ikawa'), machine('Gene')]);
    await fixture.whenStable();
    expect(labels(element)).toEqual(['Ikawa', 'Gene']);
  });

  it('says when there is no current machine', async () => {
    entries.set([machine('Behmor', true)]);
    const fixture = await render({});

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'PAGE_ROASTING_MACHINE_LIST_NO_MACHINES_EXISTING',
    );
  });

  it('offers the archive only when asked for and when there are archived machines', async () => {
    const tabs = (element: HTMLElement) =>
      element.querySelectorAll('ion-segment-button').length;

    expect(tabs((await render({})).nativeElement as HTMLElement)).toBe(1);
    const fixture = await render({ showFinished: true });
    const element = fixture.nativeElement as HTMLElement;
    expect(tabs(element)).toBe(2);

    fixture.componentInstance.segment.set('archive');
    await fixture.whenStable();
    expect(labels(element)).toEqual(['Behmor']);

    entries.set([machine('Gene')]);
    await fixture.whenStable();
    expect(tabs(element)).toBe(1);
    expect(element.textContent).toContain(
      'PAGE_ROASTING_MACHINE_LIST_NO_ARCHIVED_MACHINES_EXISTING',
    );
  });

  it('opens on the current machines for a chosen archived or deleted machine, keeping it chosen', async () => {
    for (const chosen of ['behmor', 'deleted', '']) {
      const fixture = await render({
        selectedValues: [chosen],
        showFinished: true,
      });
      const element = fixture.nativeElement as HTMLElement;

      expect(fixture.componentInstance.segment())
        .withContext(chosen)
        .toBe('open');
      expect(labels(element)).withContext(chosen).toEqual(['Gene', 'Aillio']);
      expect(fixture.componentInstance.radioSelection())
        .withContext(chosen)
        .toBe(chosen);
    }
  });

  it('chooses one machine by its uuid and name', async () => {
    const fixture = await render({ selectedValues: ['gene'] });
    fixture.componentInstance.radioSelection.set('behmor');

    fixture.componentInstance.choose();

    expect(dismiss).toHaveBeenCalledOnceWith(
      { selected_values: ['behmor'], selected_text: 'Behmor' },
      undefined,
      RoastingMachineModalSelectComponent.COMPONENT_ID,
    );
  });

  // Before, choosing without a machine threw and left the chooser open.
  it('stays open when no machine or one no longer stored is chosen', async () => {
    const fixture = await render({});
    fixture.componentInstance.choose();
    fixture.componentInstance.radioSelection.set('deleted');
    fixture.componentInstance.choose();

    expect(dismiss).not.toHaveBeenCalled();
  });

  it('chooses several machines in stored order and drops ones no longer stored', async () => {
    const fixture = await render({
      multiple: true,
      showFinished: true,
      selectedValues: ['behmor', 'deleted'],
    });
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('ion-checkbox').length).toBe(2);
    fixture.componentInstance.segment.set('archive');
    await fixture.whenStable();
    expect(labels(element)).toEqual(['Behmor']);

    fixture.componentInstance.tick('aillio', true);
    fixture.componentInstance.tick('gene', true);
    fixture.componentInstance.tick('behmor', false);
    fixture.componentInstance.tick('behmor', true);
    fixture.componentInstance.choose();

    expect(dismiss).toHaveBeenCalledOnceWith(
      {
        selected_values: ['gene', 'aillio', 'behmor'],
        selected_text: 'Gene, Aillio, Behmor',
      },
      undefined,
      RoastingMachineModalSelectComponent.COMPONENT_ID,
    );
  });

  it('closes as its own dialog without a choice', async () => {
    const fixture = await render({});

    fixture.componentInstance.dismiss();

    expect(dismiss).toHaveBeenCalledOnceWith(
      undefined,
      undefined,
      RoastingMachineModalSelectComponent.COMPONENT_ID,
    );
  });
});
