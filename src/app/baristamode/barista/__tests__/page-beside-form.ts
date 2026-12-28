import { Component, input, model, Provider, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap } from '@angular/router';

import { ModalController, NavController, Platform } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';
import { NEVER, Subject } from 'rxjs';

import type { BrewEvent } from '../../../../brew-session/brew-session';
import { Brew } from '../../../../classes/brew/brew';
import { Settings } from '../../../../classes/settings/settings';
import { BrewBrewingComponent } from '../../../../components/brews/brew-brewing/brew-brewing.component';
import { PREPARATION_TYPES } from '../../../../enums/preparations/preparationTypes';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { VisualizerService } from '../../../../services/visualizerService/visualizer-service.service';
import { BaristamodeBrewCommands } from '../../../../stores/baristamode/baristamode-brew-commands';
import { BeanStore, ingestBean } from '../../../../stores/beans/bean.store';
import { DeviceCommands } from '../../../../stores/devices/device-commands';
import { ingestMill, MillStore } from '../../../../stores/mills/mill.store';
import {
  ingestPreparation,
  PreparationStore,
} from '../../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BaristaPage } from '../barista.page';

/** The form is not part of these tests: what the page asks of it, a spec says. */
// eslint-disable-next-line @angular-eslint/component-selector -- stands in for brew-brewing
@Component({
  selector: 'brew-brewing',
  template: '<ng-content />',
  providers: [
    { provide: BrewBrewingComponent, useExisting: StandInFormComponent },
  ],
})
export class StandInFormComponent {
  public readonly baristamode = input(false);
  public readonly graphShown = input(true);
  public readonly data = model<Brew>();

  /** What the session tells. */
  public readonly tells = new Subject<BrewEvent>();
  public readonly session = signal({ events$: this.tells });
  public readonly graph = signal(undefined);
  public brewBrewingGraphEl: unknown;
  public brewBrewingPreparationDeviceEl: unknown;

  /** The page calls it. */
  public readonly ngOnDestroy = () => undefined;
}

export function formOn(
  page: ComponentFixture<BaristaPage>,
): StandInFormComponent {
  return page.debugElement.query(By.directive(StandInFormComponent))
    .componentInstance as StandInFormComponent;
}

const machineOf = (uuid: string) =>
  ingestPreparation(
    JSON.stringify({
      config: { uuid },
      type: PREPARATION_TYPES.SANREMO_YOU,
      connectedPreparationDevice: { type: 'SANREMO_YOU' },
    }),
  );

const WHAT_IS_STORED: Provider[] = [
  {
    provide: BeanStore,
    useValue: {
      entries: signal([
        ingestBean(JSON.stringify({ config: { uuid: 'bean' }, name: 'Kenya' })),
      ]),
    },
  },
  {
    provide: PreparationStore,
    useValue: { entries: signal([machineOf('you'), machineOf('second')]) },
  },
  {
    provide: MillStore,
    useValue: {
      entries: signal([
        ingestMill(JSON.stringify({ config: { uuid: 'mill' }, name: 'Niche' })),
      ]),
    },
  },
];

/** A page in a browser, with a bean, a mill and two machines. `differs` takes the place of any of it. */
export function configureBaristaPage(differs: Provider[] = []): void {
  TestBed.overrideComponent(BaristaPage, {
    remove: { imports: [BrewBrewingComponent] },
    add: { imports: [StandInFormComponent] },
  });
  const settings = new Settings();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService(),
      { provide: Platform, useValue: { is: () => false } },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap({}) } },
      },
      { provide: NavController, useValue: {} },
      {
        provide: CoffeeBluetoothDevicesService,
        useValue: { attachOnEvent: () => NEVER, getScale: () => undefined },
      },
      { provide: UISettingsStorage, useValue: { getSettings: () => settings } },
      { provide: SettingsStore, useValue: { settings: signal(settings) } },
      { provide: DeviceCommands, useValue: {} },
      {
        provide: UIHelper,
        useValue: Object.assign(
          Object.create(UIHelper.prototype) as UIHelper,
          jasmine.createSpyObj<UIHelper>('UIHelper', [
            'deviceKeepAwake',
            'deviceAllowSleepAgain',
          ]),
        ),
      },
      {
        provide: ModalController,
        useValue: jasmine.createSpyObj('ModalController', ['create']),
      },
      { provide: UIPreparationHelper, useValue: {} },
      { provide: UIAlert, useValue: {} },
      { provide: BaristamodeBrewCommands, useValue: {} },
      {
        provide: UILog,
        useValue: jasmine.createSpyObj('UILog', ['log', 'error']),
      },
      { provide: VisualizerService, useValue: {} },
      { provide: Announcer, useValue: { announce: () => true } },
      ...WHAT_IS_STORED,
      ...differs,
    ],
  });
}
