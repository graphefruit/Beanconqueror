import { computed, type Provider } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import { EMPTY, of } from 'rxjs';

import type { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import { Brew } from '../../../../classes/brew/brew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { UIAlert } from '../../../../services/uiAlert';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIGraphHelper } from '../../../../services/uiGraphHelper';
import { UIGraphStorage } from '../../../../services/uiGraphStorage.service';
import { UILog } from '../../../../services/uiLog';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import type { DrawnBrew } from '../drawn-brew';

/** The translation, which says each text as `instant` does. */
export function wordsOf(
  instant: (key: string, params?: Record<string, string>) => string,
): Partial<TranslateService> {
  return {
    instant,
    get: (key: string) => of(instant(key)),
    translate: (key: string) => computed(() => instant(key)),
    getCurrentLang: () => 'en',
    onTranslationChange: EMPTY,
    onLangChange: EMPTY,
    onFallbackLangChange: EMPTY,
  };
}

/** What a graph needs of the app. `differs` takes the place of any of it. */
export function configureGraph(
  hand: () => SessionByHand,
  differs: readonly Provider[] = [],
): void {
  TestBed.configureTestingModule({
    providers: [
      {
        provide: TranslateService,
        useValue: wordsOf((key) => key),
      },
      {
        provide: UISettingsStorage,
        useFactory: () => ({ getSettings: hand().settings }),
      },
      { provide: BrewUsageStore, useValue: { storedBrewsOf: () => [] } },
      { provide: UIAlert, useValue: {} },
      { provide: UIFileHelper, useValue: {} },
      { provide: UIBrewStorage, useValue: {} },
      { provide: UIGraphStorage, useValue: {} },
      { provide: UIGraphHelper, useValue: {} },
      { provide: UIToast, useValue: {} },
      { provide: UILog, useValue: { error: () => undefined } },
      { provide: ModalController, useValue: {} },
      ...differs,
    ],
  });
}

/** An espresso of a method that is not stored. */
export function espressoOf(): Brew {
  const preparation = new Preparation();
  preparation.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
  const data = new Brew();
  spyOn(data, 'getPreparation').and.returnValue(preparation);
  return data;
}

/** A graph on a session that the spec runs by hand. `differs` is what its form says else of the brew. */
export function graphOn(
  hand: SessionByHand,
  {
    data = espressoOf(),
    ...differs
  }: { data?: Brew } & Partial<DrawnBrew> = {},
): ComponentFixture<BrewBrewingGraphComponent> {
  const fixture = TestBed.createComponent(BrewBrewingGraphComponent);
  const { inReach, scaleLink } = hand.run.parts;
  const brew: DrawnBrew = {
    suppliers: inReach,
    machine: computed(() => {
      const { connected, type } = hand.machine.connection() ?? {};
      return connected ? type : undefined;
    }),
    scaleIsSilent: scaleLink.unheard,
    stop: () => ({}),
    hasFirstDripField: () => false,
    changeFirstDrip: () => undefined,
    ...differs,
  };
  for (const [name, value] of Object.entries({
    data,
    session: hand.run,
    chart: hand.chart,
    brew,
  })) {
    fixture.componentRef.setInput(name, value);
  }
  fixture.detectChanges();
  return fixture;
}
