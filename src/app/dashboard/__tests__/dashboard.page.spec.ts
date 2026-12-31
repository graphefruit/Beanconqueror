import {
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { Settings } from '../../../classes/settings/settings';
import { ScreenReaderState } from '../../../services/a11y/screen-reader-state.service';
import { BrewSetup } from '../../../services/brew-setup.service';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { BeanStore } from '../../../stores/beans/bean.store';
import {
  BrewOverview,
  BrewOverviewStore,
} from '../../../stores/brews/brew-overview.store';
import { MillStore } from '../../../stores/mills/mill.store';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { DashboardPage } from '../dashboard.page';
import { HomeBlocksComponent } from '../home-blocks/home-blocks.component';

/** The tokens and blocks of the app. */
@Component({
  selector: 'test-theme',
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../theme/bq-tokens.scss',
    '../../../theme/_bq-blocks.scss',
  ],
  template: ``,
})
class ThemeComponent {}

const entry = (uuid: string, finished = false) => ({
  finished,
  config: { uuid },
});

function setUp() {
  const overview = signal<BrewOverview>({
    count: 0,
    lastBrewAt: undefined,
    recent: [],
    week: 0,
    newestByMethod: new Map(),
  });
  const beans = signal<readonly unknown[]>([]);
  const mills = signal<readonly unknown[]>([]);
  const preparations = signal<readonly unknown[]>([]);
  const settings = signal(new Settings());
  const brewHelper = {
    addBrew: jasmine.createSpy('addBrew').and.resolveTo(true),
    longPressAddBrew: jasmine.createSpy('longPressAddBrew').and.resolveTo(),
  };
  const brewSetup = { add: jasmine.createSpy('add').and.resolveTo() };
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService(),
      provideRouter([]),
      { provide: BrewOverviewStore, useValue: { overview } },
      { provide: BeanStore, useValue: { entries: beans } },
      { provide: MillStore, useValue: { entries: mills } },
      { provide: PreparationStore, useValue: { entries: preparations } },
      { provide: SettingsStore, useValue: { settings } },
      { provide: UIBrewHelper, useValue: brewHelper },
      { provide: BrewSetup, useValue: brewSetup },
      { provide: ScreenReaderState, useValue: { on: signal(false) } },
    ],
  });
  TestBed.overrideComponent(DashboardPage, {
    remove: { imports: [HomeBlocksComponent] },
    add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation('en', {
    NAV_HOME: 'Home',
    ADD_BREW: 'New brew',
    HOME_NO_BREW: 'No brew yet.',
    HOME_SET_UP: 'Set up',
    HOME_MISSING: 'Still missing: {{steps}}',
    HOME_STEP_BEAN: 'Bean',
    HOME_STEP_PREPARATION: 'Preparation',
    HOME_STEP_MILL: 'Grinder',
    STATISTIC_CUSTOMIZE: 'Customize {{page}}',
    STATISTIC_CARDS_COUNT: '{{count}} of {{total}} cards',
  });
  translate.use('en');
  const fixture = TestBed.createComponent(DashboardPage);
  fixture.detectChanges();
  const element = fixture.nativeElement as HTMLElement;
  return {
    overview,
    beans,
    mills,
    preparations,
    settings,
    brewHelper,
    brewSetup,
    fixture,
    element,
    render: async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    },
    button: () =>
      element.querySelector<HTMLButtonElement>('app-empty-state button'),
    plus: () =>
      element.querySelector<HTMLButtonElement>('app-add-button button'),
  };
}

describe('DashboardPage', () => {
  it('keeps the row to customize Home off the card above', async () => {
    const t = setUp();
    TestBed.createComponent(ThemeComponent);
    t.overview.update((overview) => ({ ...overview, count: 1 }));
    await t.render();

    // The second component took the page out of the document, and the content of
    // Ionic renders no slot here: what it holds would have no style.
    t.element.append(t.element.querySelector('.column'));
    document.body.append(t.element);
    const style = getComputedStyle(t.element.querySelector('.customize-list'));
    expect(style.marginTop).toBe('24px');
    expect(style.marginLeft).toBe('16px');
  });

  it('names the page Home in the bar and as its title', () => {
    const { element } = setUp();

    expect(element.querySelector('app-bar-title')).not.toBeNull();
    expect(element.querySelector('app-list-head h1')?.textContent?.trim()).toBe(
      'Home',
    );
  });

  it('leads through each missing step first, then to a new brew', async () => {
    const t = setUp();
    await t.render();

    expect(t.element.querySelector('app-empty-state h2')?.textContent).toBe(
      'No brew yet.',
    );
    expect(t.element.querySelector('app-empty-state p')?.textContent).toBe(
      'Bean · Preparation · Grinder',
    );
    expect(t.button()?.textContent?.trim()).toBe('Set up');
    t.button()?.click();
    expect(t.brewSetup.add).toHaveBeenCalledOnceWith('bean');

    t.beans.set([entry('bean')]);
    t.preparations.set([entry('old', true)]);
    await t.render();
    expect(t.element.querySelector('app-empty-state p')?.textContent).toBe(
      'Still missing: Preparation and Grinder',
    );
    t.button()?.click();
    expect(t.brewSetup.add).toHaveBeenCalledWith('preparation');

    t.preparations.set([entry('v60')]);
    await t.render();
    t.plus()?.click();
    expect(t.brewSetup.add).toHaveBeenCalledWith('mill');
    expect(t.brewHelper.addBrew).not.toHaveBeenCalled();

    t.mills.set([entry('mill')]);
    await t.render();
    expect(t.element.querySelector('app-empty-state p')).toBeNull();
    expect(t.button()?.textContent?.trim()).toBe('New brew');
    t.button()?.click();
    expect(t.brewHelper.addBrew).toHaveBeenCalledTimes(1);
  });

  it('lets "+" say what is missing once there is a brew, as the page does not', async () => {
    const t = setUp();
    t.overview.update((overview) => ({ ...overview, count: 1 }));
    t.beans.set([entry('bean', true)]);
    await t.render();

    t.plus()?.click();

    expect(t.brewHelper.addBrew).toHaveBeenCalledTimes(1);
    expect(t.brewSetup.add).not.toHaveBeenCalled();
  });

  it('shows the blocks and "Customize Home" once there is a brew, with a count only while a card is off', async () => {
    const t = setUp();
    t.overview.update((overview) => ({ ...overview, count: 1 }));
    await t.render();

    expect(t.element.querySelector('app-empty-state')).toBeNull();
    expect(t.element.querySelector('app-home-blocks')).not.toBeNull();
    const customize = () =>
      t.element.querySelector('.customize')?.textContent?.trim();
    expect(customize()).toBe('Customize Home');

    t.settings.set(
      Object.assign(new Settings(), {
        statistics: { cards: { 'home.low': { pos: 4, on: false } } },
      }),
    );
    await t.render();

    expect(customize()?.replace(/\s+/g, ' ')).toBe(
      'Customize Home 4 of 5 cards',
    );
  });

  it('stays on Home after a new brew and offers the methods on a long press', async () => {
    const t = setUp();
    t.beans.set([entry('bean')]);
    t.preparations.set([entry('v60')]);
    t.mills.set([entry('mill')]);
    const navigate = spyOn(TestBed.inject(Router), 'navigate');
    const event = new Event('long-press');
    const prevent = spyOn(event, 'preventDefault');

    await t.fixture.componentInstance.add();
    await t.fixture.componentInstance.longPressAdd(event);

    expect(t.brewHelper.addBrew).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
    expect(t.brewHelper.longPressAddBrew).toHaveBeenCalledTimes(1);
    expect(prevent).toHaveBeenCalled();
  });
});
