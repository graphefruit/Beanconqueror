import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { Brew } from '../../../../classes/brew/brew';
import { PreparationDeviceBrew } from '../../../../classes/brew/preparationDeviceBrew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import {
  Move2Device,
  Move2Params,
} from '../../../../classes/preparationDevice/move2/move2Device';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import type { BrewBarPhase } from '../../../ui/brew-bar/brew-bar.component';
import { BrewBrewingComponent } from '../../brew-brewing/brew-brewing.component';
import { BrewBrewingPreparationDeviceComponent } from '../brew-brewing-preparation-device.component';

/** What the driver reports to whoever connects it. */
interface Connection {
  answers(): void;
  /** It did not answer, and the driver gave up. */
  fails(): void;
  lost(): void;
  /** The driver keeps trying after a loss and got through. */
  back(): void;
  readonly destroy: jasmine.Spy;
}

/**
 * A Move 2 that is switched off or carried out of reach leaves the brew form
 * as it is: its group says so and offers to connect again.
 */
describe('BrewBrewingPreparationDeviceComponent - Move 2 out of reach', () => {
  let fixture: ComponentFixture<BrewBrewingPreparationDeviceComponent>;
  let component: BrewBrewingPreparationDeviceComponent;
  let connections: Connection[];
  let phase: ReturnType<typeof signal<BrewBarPhase>>;
  let params: Move2Params;
  let preparation: Preparation;
  let alert: Record<string, jasmine.Spy>;
  let showInfoToast: jasmine.Spy;
  let announce: jasmine.Spy;

  /** The driver of the machine as far as the form uses it. */
  function driver(): Move2Device {
    const destroy = jasmine.createSpy('destroy');
    return Object.assign(Object.create(Move2Device.prototype) as Move2Device, {
      destroy,
      connect: (
        answers: () => void,
        fails: () => void,
        back: () => void,
        lost: () => void,
      ) => {
        connections.push({
          answers,
          fails,
          lost,
          // The driver tells both.
          back: () => {
            back();
            answers();
          },
          destroy,
        });
      },
    });
  }

  beforeEach(async () => {
    connections = [];
    phase = signal<BrewBarPhase>('before');
    alert = jasmine.createSpyObj('UIAlert', {
      showLoadingSpinner: Promise.resolve(),
      hideLoadingSpinner: Promise.resolve(),
      showMessage: Promise.resolve(),
    });
    showInfoToast = jasmine.createSpy('showInfoToast');
    announce = jasmine.createSpy('announce');
    const stub = (token: unknown, value: unknown = {}) => ({
      provide: token,
      useValue: value,
    });
    await TestBed.configureTestingModule({
      imports: [BrewBrewingPreparationDeviceComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        stub(UIAlert, alert),
        stub(UILog, jasmine.createSpyObj('UILog', ['error'])),
        stub(UIPreparationHelper, { getConnectedDevice: () => driver() }),
        stub(UIBrewStorage, { getAllEntries: () => [] }),
        stub(BrewUsageStore, { storedBrewsOf: () => [] }),
        stub(UISettingsStorage, { getSettings: () => ({}) }),
        stub(UIToast, { showInfoToast }),
        stub(Announcer, { announce }),
        ...[
          UIHelper,
          UIBeanStorage,
          UIPreparationStorage,
          ModalController,
          UIBrewHelper,
        ].map((token) => stub(token)),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BrewBrewingPreparationDeviceComponent);
    component = fixture.componentInstance;
    component.brewComponent = {
      barButtons: () => ({ phase: phase(), side: [], main: 'start' }),
    } as unknown as BrewBrewingComponent;
    preparation = {
      config: { uuid: 'espresso' },
      connectedPreparationDevice: {
        type: PreparationDeviceType.MOVE2,
        customParams: {},
      },
    } as unknown as Preparation;
    const deviceBrew = new PreparationDeviceBrew();
    deviceBrew.type = PreparationDeviceType.MOVE2;
    params = Object.assign(new Move2Params(), { stopAtWeight: 36.5 });
    deviceBrew.params = params;
    component.data = {
      getPreparation: () => preparation,
      preparationDeviceBrew: deviceBrew,
    } as unknown as Brew;
    await fixture.whenStable();
  });

  /** The connection asked for last, once the form asked for it. */
  async function connection(count: number): Promise<Connection> {
    while (connections.length < count) {
      await new Promise((resolve) => setTimeout(resolve));
    }
    return connections[count - 1];
  }

  /** Lets the form follow what the driver reported. */
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  /** Opens the form; the machine answers or not. */
  async function open(_answers: boolean): Promise<Connection> {
    const opening = component.instancePreparationDevice();
    const first = await connection(1);
    if (_answers) {
      first.answers();
    } else {
      first.fails();
    }
    await opening;
    await fixture.whenStable();
    return first;
  }

  const host = () => fixture.nativeElement as HTMLElement;
  const awayGroup = () =>
    host().querySelector<HTMLElement>('section.sanremo-group');
  const settings = () => host().querySelector('ion-checkbox');
  const again = () =>
    awayGroup()?.querySelector<HTMLElement>('ion-item[button]') ?? null;

  it('says so in the group when the connection is lost, over nothing, and closes no form', async () => {
    const machine = await open(true);
    expect(settings()).not.toBeNull();

    machine.lost();
    await settle();

    const text = awayGroup()?.textContent ?? '';
    expect(text).toContain('SHOT_IMPORT.GROUP');
    expect(text).toContain('SANREMO_MACHINE_AWAY_TITLE');
    expect(text).toContain('PREPARATION_DEVICE.TYPE_MOVE2.AWAY_CHECK');
    expect(text).toContain('PREPARATION_DEVICE.TYPE_MOVE2.STOP_AT_WEIGHT');
    expect(text).toContain('36.5 g');
    expect(awayGroup()?.getAttribute('aria-labelledby')).toBe(
      'sanremo-group-title',
    );
    expect(settings()).toBeNull();
    expect(component.uiPreparationDeviceConnected).toBeFalse();
    // Only the connecting on opening covered the form.
    expect(alert.showLoadingSpinner).toHaveBeenCalledTimes(1);
    expect(alert.showMessage).not.toHaveBeenCalled();
    expect(announce).toHaveBeenCalledOnceWith(
      'SHOT_IMPORT.GROUP_SPOKEN, SANREMO_MACHINE_AWAY_TITLE',
    );
    // The driver keeps the machine and goes on trying.
    expect(machine.destroy).not.toHaveBeenCalled();
    expect(component.preparationDevice).toBeDefined();
  });

  it('shows the settings again once the driver got through', async () => {
    const machine = await open(true);
    machine.lost();
    await settle();

    machine.back();
    await settle();

    expect(settings()).not.toBeNull();
    expect(awayGroup()).toBeNull();
    expect(component.uiPreparationDeviceConnected).toBeTrue();
    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'PREPARATION_DEVICE.TYPE_MOVE2.RECONNECTION_COULD_BE_ESTABLISHED',
    );
  });

  it('connects again on a tap without covering the form and keeps what was set', async () => {
    const machine = await open(true);
    params.remotePreinfusionEnable = true;
    machine.lost();
    await settle();
    expect(again()?.textContent).toContain('PREPARATION_MACHINE_RECONNECT');

    again()?.click();
    const second = await connection(2);
    await settle();

    expect(machine.destroy).toHaveBeenCalledTimes(1);
    expect(again()?.textContent).toContain(
      'PREPARATION_MACHINE_STATE_CHECKING',
    );
    // A second tap asks for no third connection.
    again()?.click();
    second.answers();
    await settle();

    expect(connections.length).toBe(2);
    expect(alert.showLoadingSpinner).toHaveBeenCalledTimes(1);
    expect(settings()).not.toBeNull();
    expect(component.uiPreparationDeviceConnected).toBeTrue();
    expect(component.data.preparationDeviceBrew.params).toBe(params);
    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'PREPARATION_DEVICE.TYPE_MOVE2.RECONNECTION_COULD_BE_ESTABLISHED',
    );
    // The row that was tapped is gone; its place names the machine.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(document.activeElement?.getAttribute('role')).toBe('heading');
  });

  it('can connect again when the machine did not answer on opening', async () => {
    await open(false);
    expect(alert.showMessage).toHaveBeenCalledTimes(1);
    expect(awayGroup()?.textContent).toContain('SANREMO_MACHINE_AWAY_TITLE');

    again()?.click();
    (await connection(2)).fails();
    await settle();

    // Still away: the group says it, no second message covers the form.
    expect(again()?.textContent).toContain('PREPARATION_MACHINE_RECONNECT');
    expect(alert.showMessage).toHaveBeenCalledTimes(1);
    expect(announce.calls.allArgs()).toEqual([
      ['SHOT_IMPORT.GROUP_SPOKEN, PREPARATION_MACHINE_STATE_CHECKING'],
      ['SHOT_IMPORT.GROUP_SPOKEN, SANREMO_MACHINE_AWAY_TITLE'],
    ]);
    expect(connections[1].destroy).toHaveBeenCalled();
    expect(component.preparationDevice).toBeUndefined();

    again()?.click();
    (await connection(3)).answers();
    await settle();

    expect(settings()).not.toBeNull();
  });

  it('leaves the machine of a running brew to the driver', async () => {
    const machine = await open(true);
    phase.set('running');
    machine.lost();
    await settle();

    expect(awayGroup()?.textContent).toContain('SANREMO_MACHINE_AWAY_TITLE');
    // A new connection would drop the machine the stop is sent to.
    expect(again()).toBeNull();

    phase.set('done');
    await settle();
    expect(again()).not.toBeNull();
  });

  it('forgets a connection that comes through after the form was left', async () => {
    const machine = await open(true);
    machine.lost();
    await settle();
    again()?.click();
    const second = await connection(2);

    await component.ngOnDestroy();
    second.answers();
    await settle();

    expect(second.destroy).toHaveBeenCalled();
    expect(component.preparationDevice).toBeUndefined();
    expect(showInfoToast).not.toHaveBeenCalled();
  });
});
