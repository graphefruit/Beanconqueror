import {
  ChangeDetectionStrategy,
  Component,
  input,
  provideZonelessChangeDetection,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { IonContent, ModalController } from '@ionic/angular';

import { provideTranslateService, TranslatePipe } from '@ngx-translate/core';

import { SheetHeadComponent } from '../../../../components/ui/sheet-head/sheet-head.component';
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
      set: {
        imports: [
          TranslatePipe,
          IonContent,
          SheetHeadComponent,
          CuppingRadarStubComponent,
        ],
      },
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

  it('closes the sheet it sits in from its head', async () => {
    const fixture = TestBed.createComponent(BrewCuppingChartComponent);
    fixture.componentRef.setInput('cupping', cupping);
    await fixture.whenStable();
    const modal = document.createElement(
      'ion-modal',
    ) as unknown as HTMLElement & {
      dismiss: jasmine.Spy;
    };
    modal.dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    const head = (fixture.nativeElement as HTMLElement).querySelector(
      'app-sheet-head',
    );
    modal.append(head);
    document.body.append(modal);

    (
      fixture.componentInstance as unknown as {
        close: (from: EventTarget | null) => void;
      }
    ).close(head);
    modal.remove();

    expect(modal.dismiss.calls.allArgs()).toEqual([[undefined, 'cancel']]);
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
