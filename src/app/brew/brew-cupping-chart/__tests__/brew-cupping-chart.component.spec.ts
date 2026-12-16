import {
  ChangeDetectionStrategy,
  Component,
  input,
  provideZonelessChangeDetection,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { CuppingRadarComponent } from '../../../../components/cupping-radar/cupping-radar.component';
import { ICupping } from '../../../../interfaces/cupping/iCupping';
import { BrewCuppingChartComponent } from '../brew-cupping-chart.component';

@Component({
  selector: 'cupping-radar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
class CuppingRadarStubComponent {
  public readonly cupping = input<ICupping>();
  public readonly readonly = input(false);
}

describe('BrewCuppingChartComponent', () => {
  const cupping = { body: 7, notes: 'Juicy' } as ICupping;

  beforeEach(() => {
    TestBed.overrideComponent(BrewCuppingChartComponent, {
      remove: { imports: [CuppingRadarComponent] },
      add: { imports: [CuppingRadarStubComponent] },
    });
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideTranslateService()],
    });
  });

  it('shows the cupping only to read, under its name', async () => {
    const fixture = TestBed.createComponent(BrewCuppingChartComponent);
    fixture.componentRef.setInput('cupping', cupping);
    await fixture.whenStable();

    const radar = fixture.debugElement.children
      .flatMap((child) => [child, ...child.children])
      .find((element) => element.name === 'cupping-radar');
    const stub = radar?.componentInstance as CuppingRadarStubComponent;
    expect(stub.cupping()).toBe(cupping);
    expect(stub.readonly()).toBeTrue();
  });

  it('opens as a sheet with the cupping', async () => {
    const present = jasmine.createSpy('present').and.resolveTo();
    const create = jasmine.createSpy('create').and.resolveTo({
      present,
      onWillDismiss: () => Promise.resolve({}),
    });

    await BrewCuppingChartComponent.open(
      { create } as unknown as ModalController,
      cupping,
      false,
    );

    expect(create.calls.mostRecent().args[0]).toEqual(
      jasmine.objectContaining({
        component: BrewCuppingChartComponent,
        componentProps: { cupping },
      }),
    );
    expect(present.calls.count()).toBe(1);
  });
});
