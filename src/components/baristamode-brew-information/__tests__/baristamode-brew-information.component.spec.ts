import {
  ChangeDetectionStrategy,
  Component,
  input,
  signal,
} from '@angular/core';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';

import { IBaristamodeBrew } from '../../../interfaces/brew/iBaristamodeBrew';
import { UIAlert } from '../../../services/uiAlert';
import { UIBaristamodeBrewStorage } from '../../../services/uiBaristamodeBrewStorage';
import { UIExcel } from '../../../services/uiExcel';
import { UIGraphHelper } from '../../../services/uiGraphHelper';
import { UIHelper } from '../../../services/uiHelper';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { VisualizerService } from '../../../services/visualizerService/visualizer-service.service';
import { ingestShot } from '../../../stores/baristamode/baristamode-brew.store';
import { DeepReadonly } from '../../../stores/core/read-only';
import { GraphDisplayCardComponent } from '../../graph-display-card/graph-display-card.component';
import { BaristamodeBrewInformationComponent } from '../baristamode-brew-information.component';

@Component({
  selector: 'graph-display-card',
  template: '',
})
class GraphDisplayCardStubComponent {
  public readonly flowProfilePath = input<string>();
  public readonly chartHeight = input<number>();
}

/** Like the shot list: the card sits in an OnPush view nobody marks dirty. */
@Component({
  selector: 'onpush-host',
  imports: [BaristamodeBrewInformationComponent],
  template: '<baristamode-brew-information [brew]="shot()" />',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class OnPushHostComponent {
  public readonly shot = signal<DeepReadonly<IBaristamodeBrew>>(
    ingestShot(
      JSON.stringify({
        config: { uuid: 'shot', unix_timestamp: 1 },
        flow_profile: 'baristamode/shot.json',
      }),
    ),
  );
}

describe('BaristamodeBrewInformationComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => ({ date_format: 'DD.MM.YYYY' }) },
        },
        { provide: UIGraphHelper, useValue: {} },
        { provide: ModalController, useValue: {} },
        { provide: UIBaristamodeBrewStorage, useValue: {} },
        { provide: VisualizerService, useValue: {} },
        { provide: UIAlert, useValue: {} },
        { provide: UIHelper, useValue: {} },
        { provide: UIToast, useValue: {} },
        { provide: UIExcel, useValue: {} },
      ],
    });
    TestBed.overrideComponent(BaristamodeBrewInformationComponent, {
      remove: { imports: [GraphDisplayCardComponent] },
      add: { imports: [GraphDisplayCardStubComponent] },
    });
  });

  it('shows the flow graph on the second slide once the card is measured, inside an OnPush list', fakeAsync(() => {
    const fixture = TestBed.createComponent(OnPushHostComponent);
    fixture.autoDetectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('graph-display-card')).toBeNull();

    tick(350);
    fixture.detectChanges();

    expect(element.querySelector('graph-display-card')).not.toBeNull();
  }));
});
