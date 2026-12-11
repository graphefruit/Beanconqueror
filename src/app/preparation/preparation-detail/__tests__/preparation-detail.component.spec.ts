import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationTool } from '../../../../classes/preparation/preparationTool';
import PREPARATION_TRACKING from '../../../../data/tracking/preparationTracking';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { freezeInDev } from '../../../../stores/core/read-only';
import { PreparationDetailComponent } from '../preparation-detail.component';

function tool(uuid: string, name: string): PreparationTool {
  const entry = new PreparationTool();
  entry.config.uuid = uuid;
  entry.name = name;
  return entry;
}

function entry(fields: Partial<IPreparation>) {
  const preparation = new Preparation();
  preparation.config.uuid = 'p1';
  Object.assign(preparation, fields);
  return freezeInDev(JSON.parse(JSON.stringify(preparation)) as IPreparation);
}

describe('PreparationDetailComponent', () => {
  let dismiss: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let brews: unknown[];

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss');
    trackEvent = jasmine.createSpy('trackEvent');
    brews = [];
    TestBed.configureTestingModule({
      imports: [PreparationDetailComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss } },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: UIBrewStorage, useValue: { getRawEntries: () => brews } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function render(preparation: ReturnType<typeof entry>) {
    const fixture = TestBed.createComponent(PreparationDetailComponent);
    fixture.componentRef.setInput('preparation', preparation);
    await fixture.whenStable();
    return fixture;
  }

  const values = (element: HTMLElement) =>
    [...element.querySelectorAll('.field-value')].map((value) =>
      value.textContent?.trim(),
    );

  it('shows a stored method read-only under its title, with the use of each tool', async () => {
    brews = [
      { method_of_preparation: 'p1', method_of_preparation_tools: ['t1'] },
      {
        method_of_preparation: 'p1',
        method_of_preparation_tools: ['t1', 't2'],
      },
      { method_of_preparation: 'p2', method_of_preparation_tools: ['t2'] },
    ];
    const fixture = await render(
      entry({
        name: 'V60 at home',
        type: PREPARATION_TYPES.V60,
        style_type: PREPARATION_STYLE_TYPE.POUR_OVER,
        note: 'Light roasts\nonly',
        tools: [tool('t1', 'Paper filter'), tool('t2', 'Metal filter')],
      }),
    );
    const element = fixture.nativeElement as HTMLElement;

    const headings = element.querySelectorAll('h1, [role="heading"]');
    expect(headings.length).toBe(1);
    expect(headings[0].textContent?.trim()).toBe(en.DETAIL_PREPARATION);
    expect(values(element)).toEqual([
      en.PREPARATION_TYPE_V60,
      'V60 at home',
      en.PREPARATION_STYLE_POUR_OVER,
    ]);
    expect(
      [...element.querySelectorAll('ion-chip')].map((chip) =>
        chip.textContent?.replace(/\s+/g, ' ').trim(),
      ),
    ).toEqual(['Paper filter 2', 'Metal filter 1']);
    expect(element.querySelector('pre')?.textContent).toBe(
      'Light roasts\nonly',
    );
  });

  it('shows a dash for a method without tools and follows a new method', async () => {
    const fixture = await render(
      entry({ name: 'Moka', style_type: PREPARATION_STYLE_TYPE.ESPRESSO }),
    );
    const element = fixture.nativeElement as HTMLElement;
    expect(values(element)).toContain('-');
    expect(element.querySelector('ion-chip')).toBeNull();
    expect(values(element)).toContain(en.PREPARATION_STYLE_ESPRESSO);

    fixture.componentRef.setInput(
      'preparation',
      entry({
        name: 'Press',
        style_type: PREPARATION_STYLE_TYPE.FULL_IMMERSION,
      }),
    );
    await fixture.whenStable();
    expect(values(element)).toContain('Press');
    expect(values(element)).toContain(en.PREPARATION_STYLE_FULL_IMMERSION);

    fixture.componentRef.setInput(
      'preparation',
      entry({ style_type: PREPARATION_STYLE_TYPE.PERCOLATION }),
    );
    await fixture.whenStable();
    expect(values(element)).toContain(en.PREPARATION_STYLE_PERCOLATION);
  });

  it('tracks the opening and closes as its own dialog', async () => {
    const fixture = await render(entry({ name: 'Moka' }));

    fixture.componentInstance.ionViewWillEnter();
    fixture.componentInstance.dismiss();

    expect(trackEvent).toHaveBeenCalledOnceWith(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS.DETAIL,
    );
    expect(dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      PreparationDetailComponent.COMPONENT_ID,
    );
  });
});
