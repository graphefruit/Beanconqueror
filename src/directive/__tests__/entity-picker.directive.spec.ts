import {
  ChangeDetectionStrategy,
  Component,
  provideZonelessChangeDetection,
  signal,
  WritableSignal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { BeanModalSelectComponent } from '../../app/beans/bean-modal-select/bean-modal-select.component';
import { MillModalSelectComponent } from '../../app/mill/mill-modal-select/mill-modal-select.component';
import { PreparationModalSelectComponent } from '../../app/preparation/preparation-modal-select/preparation-modal-select.component';
import { PreparationToolModalSelectComponent } from '../../app/preparation/preparation-tool-modal-select/preparation-tool-modal-select.component';
import { RoastingMachineModalSelectComponent } from '../../app/roasting-section/roasting-machine/roasting-machine-modal-select/roasting-machine-modal-select.component';
import { WaterModalSelectComponent } from '../../app/water-section/water/water-modal-select/water-modal-select.component';
import { EventQueueService } from '../../services/queueService/queue-service.service';
import { BeanStore } from '../../stores/beans/bean.store';
import { MillStore } from '../../stores/mills/mill.store';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { RoastingMachineStore } from '../../stores/roasting-machines/roasting-machine.store';
import { WaterStore } from '../../stores/waters/water.store';
import { EntityKind, EntityPickerDirective } from '../entity-picker.directive';

interface ShownModal {
  component: unknown;
  componentProps: Record<string, unknown>;
  id: string;
}

const NAMED = [
  { name: 'Comandante', config: { uuid: 'a' } },
  { name: 'Niche', config: { uuid: 'b' } },
];

const BURR = {
  archived: false,
  grind_scale: { kind: 'clicks', step: 1, min: 0, max: 90 },
};
const DF64 = {
  name: 'DF64',
  config: { uuid: 'df64', unix_timestamp: 1 },
  burrs: [
    { ...BURR, config: { uuid: 'df64', unix_timestamp: 1 }, name: 'Original' },
    { ...BURR, config: { uuid: 'ssp', unix_timestamp: 2 }, name: 'SSP' },
    {
      ...BURR,
      archived: true,
      config: { uuid: 'old', unix_timestamp: 3 },
      name: 'Old',
    },
  ],
};

/** A grinder whose base burrs, on which its old brews are, were archived. */
const MIGNON = {
  name: 'Mignon',
  config: { uuid: 'mignon', unix_timestamp: 1 },
  burrs: [
    {
      ...BURR,
      archived: true,
      config: { uuid: 'mignon', unix_timestamp: 1 },
      name: 'Original',
    },
    { ...BURR, config: { uuid: 'ssp2', unix_timestamp: 2 }, name: 'SSP' },
  ],
};

const PREPARATIONS = [
  {
    config: { uuid: 'p1' },
    tools: [{ name: 'Basket 18 g', config: { uuid: 't1' } }],
  },
  {
    config: { uuid: 'p2' },
    tools: [{ name: 'Paper filter', config: { uuid: 't2' } }],
  },
];

@Component({
  imports: [EntityPickerDirective, FormsModule],
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- the hosts of the directive are Eager
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `<input
    [(ngModel)]="value"
    (ngModelChange)="changes = changes + 1"
    [appEntityPicker]="kind"
    [multiple]="multiple"
    [showFinished]="showFinished"
    [preparationId]="preparationId"
    [preparationIds]="preparationIds"
  />`,
})
class ModelHostComponent {
  public kind: EntityKind = 'mill';
  public value: string | string[] = undefined;
  public multiple = false;
  public showFinished = true;
  public preparationId: string = undefined;
  public preparationIds: string[] = [];
  public changes = 0;
}

/** As the brew form uses it: the grinder with its burrs. */
@Component({
  imports: [EntityPickerDirective, FormsModule],
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- the hosts of the directive are Eager
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `<input
    [(ngModel)]="mill"
    (ngModelChange)="burrAtChange = burr"
    appEntityPicker="mill"
    [withBurrs]="true"
    [(millBurr)]="burr"
    [keepsBurr]="keeps"
  />`,
})
class BurrHostComponent {
  public keeps = false;
  public mill = 'df64';
  public burr: string = undefined;
  public burrAtChange: string = undefined;
}

@Component({
  imports: [EntityPickerDirective, ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<input
    [formControl]="control"
    appEntityPicker="roasting-machine"
    [showFinished]="false"
  />`,
})
class FormControlHostComponent {
  public readonly control = new FormControl<string>('a');
}

describe('EntityPickerDirective', () => {
  let shown: ShownModal[];
  let answer: { selected_values: string[]; selected_burr?: string };
  let dispatch: jasmine.Spy;
  let mills: WritableSignal<unknown[]>;

  beforeEach(() => {
    shown = [];
    answer = undefined;
    dispatch = jasmine.createSpy('dispatch');
    mills = signal([DF64, MIGNON, ...NAMED]);
    const named = { entries: signal(NAMED) };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        {
          provide: ModalController,
          useValue: {
            create: (_options: ShownModal) => {
              shown.push(_options);
              return Promise.resolve({
                present: () => Promise.resolve(),
                onWillDismiss: () => Promise.resolve({ data: answer }),
              });
            },
          },
        },
        { provide: MillStore, useValue: { entries: mills } },
        { provide: BeanStore, useValue: named },
        { provide: WaterStore, useValue: named },
        { provide: RoastingMachineStore, useValue: named },
        {
          provide: PreparationStore,
          useValue: { entries: signal([...PREPARATIONS, ...NAMED]) },
        },
        // Nothing may go over the old event bus any more.
        { provide: EventQueueService, useValue: { dispatch } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      MILL_BURR_ARCHIVED_ROW: '{{label}} (archived)',
    });
    translate.use('en');
  });

  async function render<T>(
    _host: new () => T,
    _setup: (_host: T) => void = () => undefined,
  ): Promise<ComponentFixture<T>> {
    const fixture = TestBed.createComponent(_host);
    _setup(fixture.componentInstance);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  function field(_fixture: ComponentFixture<unknown>): HTMLInputElement & {
    selectedText?: string;
  } {
    return (_fixture.nativeElement as HTMLElement).querySelector('input');
  }

  async function pick(
    _fixture: ComponentFixture<unknown>,
    _answer: typeof answer,
  ): Promise<void> {
    answer = _answer;
    field(_fixture).click();
    for (let i = 0; i < 5; i++) {
      await Promise.resolve();
    }
    await _fixture.whenStable();
    _fixture.detectChanges();
  }

  const KINDS: [EntityKind, unknown][] = [
    ['bean', BeanModalSelectComponent],
    ['mill', MillModalSelectComponent],
    ['water', WaterModalSelectComponent],
    ['preparation', PreparationModalSelectComponent],
    ['preparation-tool', PreparationToolModalSelectComponent],
  ];
  for (const [kind, component] of KINDS) {
    it(`opens the chooser of a ${kind} with the chosen value`, async () => {
      const fixture = await render(ModelHostComponent, (_h) => {
        _h.kind = kind;
        _h.value = 'a';
        _h.showFinished = false;
      });
      await pick(fixture, undefined);

      expect(shown.length).toBe(1);
      expect(shown[0].component).toBe(component);
      expect(shown[0].id).toBe(
        (component as { COMPONENT_ID: string }).COMPONENT_ID,
      );
      expect(shown[0].componentProps).toEqual(
        jasmine.objectContaining({
          multiple: false,
          selectedValues: ['a'],
          showFinished: false,
        }),
      );
    });
  }

  it('shows the chosen one by name and stores its uuid', async () => {
    const fixture = await render(ModelHostComponent);
    expect(field(fixture).selectedText).toBeUndefined();

    await pick(fixture, { selected_values: ['b'] });

    expect(fixture.componentInstance.value).toBe('b');
    expect(fixture.componentInstance.changes).toBe(1);
    expect(field(fixture).selectedText).toBe('Niche');
  });

  it('names several chosen ones in a list and stores all uuids', async () => {
    const fixture = await render(ModelHostComponent, (_h) => {
      _h.multiple = true;
      _h.value = ['a'];
    });
    expect(field(fixture).selectedText).toBe('Comandante');
    expect(shown.length).toBe(0);

    await pick(fixture, { selected_values: ['a', 'b'] });

    expect(shown[0].componentProps.selectedValues).toEqual(['a']);
    expect(shown[0].componentProps.multiple).toBeTrue();
    expect(fixture.componentInstance.value).toEqual(['a', 'b']);
    expect(field(fixture).selectedText).toBe('Comandante, Niche');
  });

  it('keeps the value when the chooser closes without a choice', async () => {
    const fixture = await render(ModelHostComponent, (_h) => {
      _h.value = 'a';
    });
    await pick(fixture, undefined);
    expect(fixture.componentInstance.value).toBe('a');
    expect(fixture.componentInstance.changes).toBe(0);
  });

  it('updates the name when the host changes the value', async () => {
    const fixture = await render(ModelHostComponent, (_h) => {
      _h.value = 'a';
    });
    fixture.componentInstance.value = 'b';
    fixture.changeDetectorRef.markForCheck();
    await fixture.whenStable();
    expect(field(fixture).selectedText).toBe('Niche');
  });

  it('leaves out a uuid that is no longer stored', async () => {
    const fixture = await render(ModelHostComponent, (_h) => {
      _h.multiple = true;
      _h.value = ['gone', 'b'];
    });
    expect(field(fixture).selectedText).toBe('Niche');
  });

  it('shows the new name once the entry is renamed in its store', async () => {
    const fixture = await render(ModelHostComponent, (_h) => {
      _h.value = 'a';
    });
    expect(field(fixture).selectedText).toBe('Comandante');

    mills.set([{ name: 'Comandante C40', config: { uuid: 'a' } }]);
    await fixture.whenStable();

    expect(field(fixture).selectedText).toBe('Comandante C40');
  });

  it('tells of a chosen method once, by the change of the model alone', async () => {
    const fixture = await render(ModelHostComponent, (_h) => {
      _h.kind = 'preparation';
    });
    await pick(fixture, { selected_values: ['b'] });
    expect(fixture.componentInstance.value).toBe('b');
    expect(fixture.componentInstance.changes).toBe(1);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('names a tool of the method it belongs to', async () => {
    const fixture = await render(ModelHostComponent, (_h) => {
      _h.kind = 'preparation-tool';
      _h.multiple = true;
      _h.preparationId = 'p1';
      _h.value = ['t1'];
    });
    expect(field(fixture).selectedText).toBe('Basket 18 g');

    await pick(fixture, { selected_values: ['t1'] });
    expect(shown[0].componentProps).toEqual(
      jasmine.objectContaining({ preparationId: 'p1', preparationIds: [] }),
    );
  });

  it('names a tool from any of several methods', async () => {
    const fixture = await render(ModelHostComponent, (_h) => {
      _h.kind = 'preparation-tool';
      _h.multiple = true;
      _h.preparationIds = ['p1', 'p2'];
      _h.value = ['t2', 'unknown'];
    });
    expect(field(fixture).selectedText).toBe('Paper filter');
  });

  it('works on a reactive form control', async () => {
    const fixture = await render(FormControlHostComponent);
    expect(field(fixture).selectedText).toBe('Comandante');

    await pick(fixture, { selected_values: ['b'] });

    expect(shown[0].component).toBe(RoastingMachineModalSelectComponent);
    expect(shown[0].componentProps).toEqual(
      jasmine.objectContaining({ selectedValues: ['a'], showFinished: false }),
    );
    expect(fixture.componentInstance.control.value).toBe('b');
    expect(field(fixture).selectedText).toBe('Niche');
  });

  describe('with burrs', () => {
    it('hands the chooser the burrs of the brew and takes back both', async () => {
      const fixture = await render(BurrHostComponent, (_h) => {
        _h.burr = 'df64';
      });
      expect(field(fixture).selectedText).toBe('DF64 – Original');

      await pick(fixture, { selected_values: ['df64'], selected_burr: 'ssp' });

      expect(shown[0].componentProps).toEqual(
        jasmine.objectContaining({ withBurrs: true, selectedBurr: 'df64' }),
      );
      expect(fixture.componentInstance.burr).toBe('ssp');
      // The burrs are set when the grinder change is reported.
      expect(fixture.componentInstance.burrAtChange).toBe('ssp');
      expect(field(fixture).selectedText).toBe('DF64 – SSP');
    });

    it('clears the burrs when a grinder without a choice is taken', async () => {
      const fixture = await render(BurrHostComponent, (_h) => {
        _h.burr = 'ssp';
      });
      await pick(fixture, { selected_values: ['b'] });

      expect(fixture.componentInstance.mill).toBe('b');
      expect(fixture.componentInstance.burr).toBeUndefined();
      expect(field(fixture).selectedText).toBe('Niche');
    });

    it('names and hands on the archived burrs an edited brew keeps', async () => {
      const fixture = await render(BurrHostComponent, (_h) => {
        _h.burr = 'old';
        _h.keeps = true;
      });
      expect(field(fixture).selectedText).toBe('DF64 – Old (archived)');

      await pick(fixture, { selected_values: ['df64'], selected_burr: 'old' });

      expect(shown[0].componentProps).toEqual(
        jasmine.objectContaining({ selectedBurr: 'old', keepsBurr: true }),
      );
      expect(fixture.componentInstance.burr).toBe('old');
    });

    it('names the archived base burrs of an edited brew without burrs', async () => {
      const fixture = await render(BurrHostComponent, (_h) => {
        _h.mill = 'mignon';
        _h.keeps = true;
      });
      expect(field(fixture).selectedText).toBe('Mignon – Original (archived)');
    });

    it('names only the grinder while its burrs are set silently', async () => {
      const fixture = await render(BurrHostComponent);
      expect(field(fixture).selectedText).toBe('DF64');
    });
  });
});
