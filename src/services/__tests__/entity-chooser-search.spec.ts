import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { IonApp, provideIonicAngular } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { Mill } from '../../classes/mill/mill';
import { Settings } from '../../classes/settings/settings';
import { BrewUsageStore } from '../../stores/brews/brew-usage.store';
import { MillStore } from '../../stores/mills/mill.store';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { SettingsStore } from '../../stores/settings/settings.store';
import { VesselStore } from '../../stores/vessels/vessel.store';
import { Announcer } from '../a11y/announcer.service';
import { ChooserInputs, ChooserKind, EntityChooser } from '../entity-chooser';
import { UIMillHelper } from '../uiMillHelper';

/** A phone of 390 by 700, with the tokens and blocks of the app. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonApp],
  encapsulation: ViewEncapsulation.None,
  styleUrls: ['../../theme/bq-tokens.scss', '../../theme/_bq-blocks.scss'],
  template: `<ion-app
    style="position: absolute; inset: 0 auto auto 0; width: 390px; height: 700px"
  />`,
})
class PhoneComponent {}

/** As many as a chooser offers a search for. */
const NAMES = [
  'Comandante',
  'Encore',
  'Fellow',
  'Helor',
  'Kinu',
  'Lido',
  'Niche',
  'Ode',
  'Zerno',
];

const NINE = NAMES.map((name) => ({
  name,
  archived: false,
  finished: false,
  weight: 200,
  config: { uuid: name, unix_timestamp: 1 },
}));

const GRINDERS = NINE.map((entry) => ({ ...new Mill(), ...entry }));

const frame = () => new Promise((next) => requestAnimationFrame(next));

describe('the sheet of a chooser with a search', () => {
  let phone: ComponentFixture<PhoneComponent>;

  function modal(): HTMLIonModalElement {
    return document.querySelector('ion-modal');
  }

  function upperEdge(): number {
    const { top } = modal()
      .shadowRoot.querySelector('.modal-wrapper')
      .getBoundingClientRect();
    return Math.round(top);
  }

  function shownNames(): string[] {
    return [...modal().querySelectorAll('ion-radio')]
      .map((radio) => radio.textContent)
      .flatMap((text) => NAMES.filter((name) => text.includes(name)));
  }

  async function open<K extends ChooserKind>(
    kind: K,
    inputs: ChooserInputs[K],
  ): Promise<void> {
    const shown = new Promise((resolve) =>
      document.addEventListener('ionModalDidPresent', resolve, { once: true }),
    );
    void TestBed.inject(EntityChooser).choose(kind, inputs);
    await shown;
    while (modal().querySelector('ion-item:not(.hydrated)')) {
      await frame();
    }
  }

  async function search(text: string): Promise<void> {
    const field = modal().querySelector('ion-searchbar');
    field.value = text;
    field.dispatchEvent(
      new CustomEvent('ionInput', { detail: { value: text } }),
    );
    await TestBed.inject(ApplicationRef).whenStable();
    await frame();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [PhoneComponent],
      providers: [
        provideTranslateService(),
        provideIonicAngular({
          mode: 'md',
          animated: false,
          useSetInputAPI: true,
        }),
        { provide: MillStore, useValue: { entries: signal(GRINDERS) } },
        { provide: VesselStore, useValue: { entries: signal(NINE) } },
        {
          provide: PreparationStore,
          useValue: {
            entries: signal([{ config: { uuid: 'v60' }, tools: NINE }]),
          },
        },
        {
          provide: BrewUsageStore,
          useValue: {
            byMill: signal(new Map()),
            byVessel: signal(new Map()),
            storedBrewsOf: () => [],
          },
        },
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
        { provide: Announcer, useValue: { announce: () => undefined } },
        { provide: UIMillHelper, useValue: {} },
      ],
    });
    phone = TestBed.createComponent(PhoneComponent);
    document.body.append(phone.nativeElement as HTMLElement);
    await phone.whenStable();
  });

  afterEach(async () => {
    await modal()?.dismiss();
    (phone.nativeElement as HTMLElement).remove();
  });

  async function staysWhereItIs<K extends ChooserKind>(
    kind: K,
    inputs: ChooserInputs[K],
  ): Promise<void> {
    await open(kind, inputs);
    expect(shownNames()).toEqual(NAMES);
    const before = upperEdge();

    await search('Coman');

    expect(shownNames()).toEqual(['Comandante']);
    expect(upperEdge()).toBe(before);
  }

  it('keeps its upper edge while one of nine grinders is found', () =>
    staysWhereItIs('mill', { selectedValues: [] }));

  it('keeps its upper edge while one of nine vessels is found', () =>
    staysWhereItIs('vessel', { chosen: '' }));

  it('keeps its upper edge while one of nine tools is found', () =>
    staysWhereItIs('preparation-tool', {
      selectedValues: [],
      preparationId: 'v60',
    }));
});
