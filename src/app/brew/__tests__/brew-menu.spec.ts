import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import { Brew } from '../../../classes/brew/brew';
import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { BrewShareComponent } from '../../../components/brew-share/brew-share.component';
import { ActionSheetComponent } from '../../../components/ui/action-sheet/action-sheet.component';
import { BREW_ACTION } from '../../../enums/brews/brewAction';
import { BrewBeanNames } from '../../../services/brewBeanNames/brew-bean-names';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { BrewActionRunner } from '../../../stores/brews/brew-action-runner';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { BrewMenu } from '../brew-menu';

describe('BrewMenu', () => {
  let menu: BrewMenu;
  let runner: jasmine.SpyObj<BrewActionRunner>;
  let beanName: string;

  function brew(): Brew {
    const made = new Brew();
    made.config.unix_timestamp = moment().hour(8).minute(14).unix();
    spyOn(made, 'getPreparation').and.returnValue(new Preparation());
    spyOn(made, 'isArchived').and.returnValue(false);
    return made;
  }

  beforeEach(() => {
    beanName = 'Kiambu AA';
    runner = jasmine.createSpyObj<BrewActionRunner>('BrewActionRunner', [
      'run',
      'trackMenu',
    ]);
    runner.run.and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: BrewActionRunner, useValue: runner },
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
        {
          provide: BrewBeanNames,
          useValue: { view: () => ({ name: beanName }) },
        },
        { provide: ModalController, useValue: {} },
        { provide: TabletLayoutService, useValue: { tablet: signal(true) } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      TODAY: 'Heute',
      BREW_CARD_NO_BEAN: 'Brühung',
    });
    translate.use('de');
    menu = TestBed.inject(BrewMenu);
  });

  it('names the sheet with the beans and when the brew was made', async () => {
    const pick = spyOn(ActionSheetComponent, 'pick').and.resolveTo(
      BREW_ACTION.EDIT,
    );

    expect(await menu.pick(brew())).toBe(BREW_ACTION.EDIT);

    const options = pick.calls.mostRecent().args[1];
    expect(options.title).toBe('Kiambu AA');
    expect(options.subtitle).toEqual(['Heute', '08:14']);
    expect(options.subtitleSaid).toBe('Heute · 08:14');
    expect(options.tablet).toBeTrue();
    expect(
      options.groups().map((group) => group.actions.map((one) => one.role)),
    ).toEqual([
      [BREW_ACTION.DETAIL, BREW_ACTION.EDIT],
      [
        BREW_ACTION.REPEAT,
        BREW_ACTION.RATING,
        BREW_ACTION.CUPPING,
        BREW_ACTION.SHARE,
      ],
      [BREW_ACTION.DELETE],
    ]);
    expect(runner.trackMenu.calls.count()).toBe(1);
  });

  it('names only the beans of an imported brew without a time', async () => {
    const pick = spyOn(ActionSheetComponent, 'pick').and.resolveTo(undefined);
    const made = brew();
    delete made.config.unix_timestamp;

    await menu.pick(made);

    const options = pick.calls.mostRecent().args[1];
    expect(options.title).toBe('Kiambu AA');
    expect(options.subtitle).toEqual([]);
    expect(options.subtitleSaid).toBe('');
  });

  it('names a brew without beans as a brew', () => {
    beanName = '';
    expect(menu.nameOf(brew())).toBe('Brühung');
  });

  it('runs what was chosen and opens the screen to share', async () => {
    const share = spyOn(BrewShareComponent, 'open').and.resolveTo();
    const made = brew();

    await menu.run(made, BREW_ACTION.CUPPING);
    expect(runner.run.calls.allArgs()).toEqual([[BREW_ACTION.CUPPING, made]]);
    expect(share).not.toHaveBeenCalled();

    await menu.run(made, BREW_ACTION.SHARE);
    expect(share).toHaveBeenCalled();
  });
});
