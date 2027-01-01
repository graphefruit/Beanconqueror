import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIToast } from '../../../../services/uiToast';
import {
  BrewOrderField,
  readBrewFieldOrder,
  writtenBrewOrder,
} from '../../../../stores/brews/brew-field-order-rules';
import { PreparationCommands } from '../../../../stores/preparations/preparation-commands';
import {
  ingestPreparation,
  PreparationStore,
} from '../../../../stores/preparations/preparation.store';
import { BackupCommands } from '../../../../stores/settings/backup-commands';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BrewFieldListComponent } from '../brew-field-list.component';

/** A change of the own fields of a method that could not be stored. */
describe('BrewFieldListComponent when storing fails', () => {
  let fixture: ComponentFixture<BrewFieldListComponent>;
  let list: BrewFieldListComponent;
  let method: Preparation;
  let saveCustomParameters: jasmine.Spy;
  /** Closes the message that storing failed. */
  let closeMessage: () => void;

  beforeEach(async () => {
    method = new Preparation();
    method.config.uuid = 'v60';
    method.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
    method.use_custom_parameters = true;
    Object.assign(
      method.brew_order,
      writtenBrewOrder(['bean_type', 'grind_size', 'brew_quantity']),
    );
    saveCustomParameters = jasmine
      .createSpy('saveCustomParameters')
      .and.resolveTo(false);
    TestBed.configureTestingModule({
      imports: [BrewFieldListComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: PreparationCommands, useValue: { saveCustomParameters } },
        {
          provide: PreparationStore,
          useValue: {
            entries: signal([ingestPreparation(JSON.stringify(method))]),
          },
        },
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
        {
          provide: UIAlert,
          useValue: {
            showMessage: () =>
              new Promise<void>((resolve) => (closeMessage = resolve)),
          },
        },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: BackupCommands,
          useValue: {
            backupBeforeFirstFlatBrewOrder: () => Promise.resolve(true),
          },
        },
        { provide: ModalController, useValue: {} },
        { provide: Announcer, useValue: { announce: () => undefined } },
        { provide: UIToast, useValue: {} },
        {
          provide: TabletLayoutService,
          useValue: { tablet: signal(false), split: signal(false) },
        },
      ],
    });
    fixture = TestBed.createComponent(BrewFieldListComponent);
    fixture.componentRef.setInput('data', method);
    list = fixture.componentInstance;
    await fixture.whenStable();
  });

  function toggleOf(key: string): HTMLIonToggleElement {
    return (fixture.nativeElement as HTMLElement).querySelector(
      `ion-item[id$="-${key}"] ion-toggle`,
    );
  }

  /** As a tap does: the switch turns by itself and tells of it. */
  async function tap(key: string): Promise<void> {
    const toggle = toggleOf(key);
    toggle.checked = !toggle.checked;
    toggle.dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: toggle.checked } }),
    );
    await settled();
  }

  async function settled(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  function inForm(key: string): boolean | undefined {
    return list.rows().find((row) => row.key === key)?.inForm;
  }

  it('puts the switch back once the message is closed', async () => {
    expect(toggleOf('grind_size').checked).toBeTrue();

    await tap('grind_size');
    closeMessage();
    await settled();

    expect(toggleOf('grind_size').checked).toBeTrue();
    expect(inForm('grind_size')).toBeTrue();
    expect(method.manage_parameters.grind_size).toBeTrue();
  });

  it('keeps another switch that was stored meanwhile', async () => {
    const saves: ((stored: boolean) => void)[] = [];
    saveCustomParameters.and.callFake(
      () => new Promise<boolean>((resolve) => saves.push(resolve)),
    );
    await tap('grind_size');
    await tap('brew_quantity');

    saves[1](true);
    saves[0](false);
    await settled();
    closeMessage();
    await settled();

    expect(toggleOf('grind_size').checked).toBeTrue();
    expect(toggleOf('brew_quantity').checked).toBeFalse();
    expect(inForm('brew_quantity')).toBeFalse();
  });

  it('puts a moved field back to its place', async () => {
    const before = list.rows().map((row) => row.key);

    const moved = list.move({ from: 1, to: 0 });
    await settled();
    expect(list.rows()[0].key).toBe('grind_size');
    closeMessage();
    await moved;
    await settled();

    expect(list.rows().map((row) => row.key)).toEqual(before);
    expect(readBrewFieldOrder(method.brew_order)[0]).toBe(
      'bean_type' satisfies BrewOrderField,
    );
  });
});
