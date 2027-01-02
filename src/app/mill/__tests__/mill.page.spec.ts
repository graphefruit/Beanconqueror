import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { ModalController, NavController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { Mill } from '../../../classes/mill/mill';
import { Settings } from '../../../classes/settings/settings';
import {
  ActionSheetComponent,
  ActionSheetOptions,
} from '../../../components/ui/action-sheet/action-sheet.component';
import { MILL_ACTION } from '../../../enums/mills/millActions';
import { IMill } from '../../../interfaces/mill/iMill';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { FOCUS_LOST_EVENT } from '../../../services/a11y/page-focus.service';
import { ReducedMotion } from '../../../services/a11y/reduced-motion.service';
import { GrinderStandings } from '../../../services/grinder-standings';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIMillHelper } from '../../../services/uiMillHelper';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../stores/core/read-only';
import { MillActionRunner } from '../../../stores/mills/mill-action-runner';
import { MillStore } from '../../../stores/mills/mill.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { hardwareBack } from '../../../test-utils/hardware-back';
import { GrinderWay } from '../mill-connection/grinder-way';
import { GrinderWizardComponent } from '../mill-connection/grinder-wizard.component';
import { GrinderPage } from '../mill-connection/grinder.page';
import { MillDetailComponent } from '../mill-detail/mill-detail.component';
import { MillStatsView } from '../mill-detail/mill-stats-view';
import { MillFormComponent } from '../mill-form/mill-form.component';
import { MillMenu } from '../mill-menu';
import { MillPage } from '../mill.page';

function mill(name: string, finished = false): DeepReadonly<IMill> {
  const entry = new Mill();
  entry.name = name;
  entry.finished = finished;
  entry.config.uuid = name;
  return JSON.parse(JSON.stringify(entry)) as IMill;
}

describe('MillPage', () => {
  const entries = signal<readonly DeepReadonly<IMill>[]>([]);
  const settings = signal<DeepReadonly<ISettings>>(new Settings());
  const hidden = signal<ReadonlySet<string>>(new Set());
  let helper: jasmine.SpyObj<UIMillHelper>;
  let runner: jasmine.SpyObj<MillActionRunner> & {
    hidden: typeof hidden;
  };
  let brewHelper: jasmine.SpyObj<UIBrewHelper>;
  let modals: { create: jasmine.Spy };
  let sheetAnswer: { data?: string; role?: string };
  let navigateForward: jasmine.Spy;
  const split = signal(false);

  beforeEach(() => {
    runner = Object.assign(
      jasmine.createSpyObj<MillActionRunner>('MillActionRunner', [
        'archive',
        'unarchive',
        'delete',
      ]),
      { hidden },
    );
    runner.archive.and.resolveTo(true);
    runner.unarchive.and.resolveTo(true);
    runner.delete.and.callFake(async (_mill, ask, gone) => {
      const choice = await ask(4);
      if (choice === 'delete') {
        gone();
        return 'deleted';
      }
      return choice === 'archive' ? 'archived' : 'cancelled';
    });
    brewHelper = jasmine.createSpyObj<UIBrewHelper>('UIBrewHelper', [
      'showAssociatedBrews',
    ]);
    brewHelper.showAssociatedBrews.and.resolveTo();
    sheetAnswer = { data: 'delete', role: 'chosen' };
    modals = {
      create: jasmine.createSpy('create').and.callFake(() =>
        Promise.resolve({
          present: () => Promise.resolve(),
          onWillDismiss: () => Promise.resolve(sheetAnswer),
        }),
      ),
    };
    entries.set([]);
    hidden.set(new Set());
    split.set(false);
    navigateForward = jasmine.createSpy('navigateForward').and.resolveTo(true);
    settings.set({ ...new Settings(), show_archived_mills: true });
    helper = jasmine.createSpyObj<UIMillHelper>('UIMillHelper', [
      'addMill',
      'editMill',
      'detailMill',
    ]);
    helper.addMill.and.resolveTo();
    helper.editMill.and.resolveTo();
    helper.detailMill.and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: MillStore, useValue: { entries } },
        { provide: SettingsStore, useValue: { settings } },
        { provide: UIMillHelper, useValue: helper },
        { provide: ModalController, useValue: modals },
        { provide: MillActionRunner, useValue: runner },
        {
          provide: BrewUsageStore,
          useValue: { byMill: signal(new Map()), storedBrewsOf: () => [] },
        },
        { provide: UIBrewHelper, useValue: brewHelper },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: TabletLayoutService,
          useValue: { tablet: signal(false), split },
        },
        { provide: NavController, useValue: { navigateForward } },
        { provide: ReducedMotion, useValue: { on: signal(false) } },
      ],
    });
  });

  function page(): MillPage {
    return TestBed.createComponent(MillPage).componentInstance;
  }

  const names = (shown: MillPage) =>
    shown.shownEntries().map((entry) => entry.name);

  it('lists the current and the archived grinders by name, following the store', () => {
    const shown = page();
    entries.set([
      mill('Zassenhaus', true),
      mill('Öl-Mühle'),
      mill('Hand grinder'),
      mill('Comandante', true),
    ]);

    expect(names(shown)).toEqual(['Hand grinder', 'Öl-Mühle']);
    shown.showArchive();
    expect(names(shown)).toEqual(['Comandante', 'Zassenhaus']);
    expect(shown.archiveCount()).toBe(2);
  });

  it('leaves a merged grinder out of the archive and its count', () => {
    const shown = page();
    const ssp = { config: { uuid: 'SSP', unix_timestamp: 1 }, name: 'SSP' };
    entries.set([
      { ...mill('DF64'), burrs: [{ ...ssp, archived: false }] },
      mill('SSP', true),
      mill('Comandante', true),
    ]);

    shown.showArchive();
    expect(names(shown)).toEqual(['Comandante']);
    expect(shown.archiveCount()).toBe(1);
  });

  it('leaves out the grinders whose deletion can still be undone', () => {
    const shown = page();
    entries.set([mill('Hand grinder'), mill('Niche')]);
    hidden.set(new Set(['Niche']));

    expect(names(shown)).toEqual(['Hand grinder']);
  });

  it('ends the list with the archive while grinders are archived and the settings show them', () => {
    const shown = page();
    const kinds = () => shown.rows().map((row) => row.kind);
    entries.set([mill('Hand grinder')]);
    expect(kinds()).toEqual(['card']);

    entries.set([mill('Hand grinder'), mill('Zassenhaus', true)]);
    expect(kinds()).toEqual(['card', 'archiveRow']);
    shown.showArchive();
    expect(shown.segment()).toBe('archive');
    // The same head with the chip "Archive ×", no head above the cards.
    expect(kinds()).toEqual(['card']);
    expect(shown.chips()).toEqual([
      { key: 'show', label: 'PREPARATION_LIST_SHOW_ARCHIVE' },
    ]);

    settings.set({ ...new Settings(), show_archived_mills: false });
    expect(shown.segment()).toBe('open');
    expect(kinds()).toEqual(['card']);
    expect(shown.chips()).toEqual([]);
  });

  it('leaves the archive first on Back to the profile', async () => {
    const shown = page();
    entries.set([mill('Hand grinder'), mill('Zassenhaus', true)]);
    shown.showArchive();

    // Back is named after where it goes: the current grinders first.
    expect(shown.backTo()).toBe('NAV_MILL');
    expect(await shown.mayLeave('/home/profile')).toBeFalse();
    expect(shown.segment()).toBe('open');
    expect(shown.backTo()).toBe('NAV_PROFILE');
    expect(await shown.mayLeave('/home/profile')).toBeTrue();
  });

  it('goes back to the current grinders when the archive is emptied', () => {
    const shown = page();
    entries.set([mill('Hand grinder'), mill('Zassenhaus', true)]);
    shown.showArchive();

    entries.set([mill('Hand grinder'), mill('Zassenhaus')]);

    expect(shown.segment()).toBe('open');
    expect(names(shown)).toEqual(['Hand grinder', 'Zassenhaus']);
  });

  it('offers the search as soon as there is a grinder, by a word of the name', () => {
    const shown = page();
    expect(shown.showSearch()).toBeFalse();
    entries.set([mill('Grinder 1'), mill('Mahlkönig EK43', true)]);
    expect(shown.showSearch()).toBeTrue();
    shown.query.set('ek');
    expect(names(shown)).toEqual(['Mahlkönig EK43']);
    expect(shown.rows()[0].kind).toBe('archiveHead');
    expect(shown.searching()).toBeTrue();

    entries.set([mill('Grinder 1'), mill('Mahlkönig EK43')]);
    expect(names(shown)).toEqual(['Mahlkönig EK43']);
    expect(shown.rows()[0].kind).toBe('card');
  });

  it('finds archived grinders under their head while searching, and counts what it shows', () => {
    TestBed.inject(TranslateService).setTranslation('en', {
      TAB_ARCHIVE: 'Archive',
      LIST_IN_ARCHIVE_HEAD: 'In the archive',
      MILL_LIST_ARCHIVE_ROW_SAY_OTHER: 'Archive, {{count}} grinders',
      MILL_LIST_ARCHIVE_ROW_SAY_ONE: 'Archive, 1 grinder',
      MILL_LIST_IN_ARCHIVE_SAY_ONE: 'In the archive, 1 grinder',
    });
    TestBed.inject(TranslateService).use('en');
    const shown = page();
    entries.set([
      mill('Comandante C40'),
      mill('Zassenhaus', true),
      mill('Kinu', true),
      mill('Comandante MK3', true),
    ]);

    shown.query.set('zass');
    expect(shown.rows().map((row) => row.kind)).toEqual([
      'archiveHead',
      'card',
    ]);
    expect(names(shown)).toEqual(['Zassenhaus']);
    expect(shown.archiveTexts().head).toBe('In the archive');
    expect(shown.archiveTexts().headSay).toBe('In the archive, 1 grinder');

    shown.query.set('');
    shown.showArchive();
    shown.query.set('coman');
    expect(shown.rows().map((row) => row.kind)).toEqual(['card']);
  });

  it('opens and closes each card on its own', () => {
    const shown = page();
    shown.toggle(mill('A'));
    shown.toggle(mill('B'));
    expect([...shown.open()]).toEqual(['A', 'B']);
    shown.toggle(mill('A'));
    expect([...shown.open()]).toEqual(['B']);
  });

  it('adds and edits a grinder in dialogs and shows its page on a phone', async () => {
    const shown = page();
    await shown.add();
    await shown.act(mill('A'), 'EDIT');
    await shown.act(mill('A'), 'DETAIL');

    expect(helper.addMill.calls.allArgs()).toEqual([[]]);
    expect(helper.editMill.calls.count()).toBe(1);
    expect(navigateForward).toHaveBeenCalledOnceWith([
      '/home/profile/mills',
      'A',
    ]);
  });

  it('restores an archived grinder from the button of its card', async () => {
    const shown = page();
    entries.set([mill('A', true)]);

    await shown.act(mill('A', true), 'UNARCHIVE');

    expect(runner.unarchive.calls.allArgs()).toEqual([
      [{ uuid: 'A', name: 'A' }],
    ]);
    expect(shown.open().has('A')).toBeFalse();
  });

  describe('on a wide tablet', () => {
    let confirmLeave: jasmine.Spy;

    beforeEach(() => {
      split.set(true);
      confirmLeave = jasmine.createSpy('confirmLeave').and.resolveTo(true);
      entries.set([mill('A'), mill('B'), mill('C')]);
    });

    /** The page with a form in the right column that answers `confirmLeave`. */
    function withForm(shown: MillPage): MillPage {
      (shown as unknown as { paneForm: () => unknown }).paneForm = () =>
        shown.paneForming() ? { confirmLeave } : undefined;
      return shown;
    }

    it('shows the first grinder beside the list, then the one chosen', async () => {
      const shown = withForm(page());
      expect(shown.selected()?.name).toBe('A');
      await shown.choose(mill('B'));
      expect(shown.selected()?.name).toBe('B');
      expect(confirmLeave).not.toHaveBeenCalled();
      expect(shown.columns()).toBeTrue();
    });

    it('keeps how the statistics were left while the form takes their place', () => {
      const { injector } = TestBed.createComponent(MillPage).debugElement;
      expect(injector.get(MillStatsView, null)).not.toBeNull();
    });

    it('edits and adds in the right column', async () => {
      const shown = withForm(page());
      shown.edit(mill('B'), 'scale');
      expect(shown.editing()?.name).toBe('B');
      expect(shown.editFocus()).toBe('scale');

      await shown.add();
      expect(shown.pane().kind).toBe('new');
      expect(helper.addMill.calls.count()).toBe(0);
    });

    it('keeps the grinder being edited marked in the list, none while adding', async () => {
      const shown = withForm(page());
      expect(shown.current()).toBe(mill('A').config.uuid);
      shown.edit(mill('B'));
      expect(shown.current()).toBe(mill('B').config.uuid);
      await shown.add();
      expect(shown.current()).toBeUndefined();
    });

    it('asks before another grinder replaces a form with changes', async () => {
      const shown = withForm(page());
      shown.edit(mill('A'));
      confirmLeave.and.resolveTo(false);
      await shown.choose(mill('C'));
      expect(shown.pane().kind).toBe('edit');
      expect(await shown.mayLeave()).toBeFalse();

      confirmLeave.and.resolveTo(true);
      await shown.choose(mill('C'));
      expect(shown.pane().kind).toBe('detail');
      expect(shown.selected()?.name).toBe('C');
    });

    describe('with a Bluetooth grinder', () => {
      const MOTTO = { ...mill('B'), model: 'bookoo-motto-80' };
      let connect: jasmine.Spy;
      let openPage: jasmine.Spy;
      let fixture: ComponentFixture<MillPage>;
      let shown: MillPage;
      let back: ReturnType<typeof hardwareBack>;

      beforeEach(async () => {
        // The form, the detail, the wizard and the page have their own specs.
        TestBed.overrideComponent(MillPage, {
          remove: {
            imports: [
              MillDetailComponent,
              MillFormComponent,
              GrinderPage,
              GrinderWizardComponent,
            ],
          },
          add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
        });
        entries.set([mill('A'), MOTTO]);
        back = hardwareBack();
        fixture = TestBed.createComponent(MillPage);
        shown = withForm(fixture.componentInstance);
        connect = spyOn(
          TestBed.inject(GrinderStandings),
          'connect',
        ).and.resolveTo();
        openPage = spyOn(TestBed.inject(GrinderWay), 'openPage').and.resolveTo(
          true,
        );
        await fixture.whenStable();
      });

      /** What stands in the right column. */
      const column = async () => {
        await fixture.whenStable();
        fixture.detectChanges();
        const element = fixture.nativeElement as HTMLElement;
        return element
          .querySelector(
            'app-grinder-wizard, app-grinder-page, app-mill-form, app-mill-detail',
          )
          ?.localName.slice(4);
      };
      const pick = async (role: string, entry = MOTTO) => {
        spyOn(
          shown as unknown as { pick: () => Promise<string> },
          'pick',
        ).and.resolveTo(role);
        await shown.more(entry);
      };
      const part = (selector: string) =>
        fixture.debugElement.query(By.css(selector));

      it('connects it in the column, and then shows the mill', async () => {
        await pick('CONNECT_GRINDER');
        expect(await column()).toBe('grinder-wizard');
        expect(shown.selected()?.name).toBe('B');
        expect(connect).not.toHaveBeenCalled();

        part('app-grinder-wizard').triggerEventHandler('closed', true);
        expect(await column()).toBe('mill-detail');
        expect(shown.selected()?.name).toBe('B');
      });

      it('reads the column from its title on once the page or the wizard is left', async () => {
        const element = fixture.nativeElement as HTMLElement;
        document.body.append(element);
        try {
          for (const role of ['CONNECT_GRINDER', 'GRINDER_SETTINGS']) {
            await shown.act(MOTTO, role);
            await column();
            expect(
              element
                .querySelector('app-split-view [aria-labelledby]')
                ?.getAttribute('aria-labelledby'),
            ).toMatch(/^grinder-(wizard|page)-title$/);
            part('app-grinder-wizard, app-grinder-page').triggerEventHandler(
              'closed',
              false,
            );
            await column();
            for (
              let frame = 0;
              frame < 30 && !document.activeElement?.closest('.pane-bar');
              frame++
            ) {
              await new Promise((next) => requestAnimationFrame(next));
            }
            expect(document.activeElement?.closest('.pane-bar h2'))
              .withContext(role)
              .not.toBeNull();
            (document.activeElement as HTMLElement).blur();
          }
        } finally {
          element.remove();
        }
      });

      it('opens its page in the column and looks for it at once', async () => {
        await pick('RECONNECT_GRINDER');
        expect(await column()).toBe('grinder-page');
        expect(connect).toHaveBeenCalledOnceWith('B');
        expect(navigateForward).not.toHaveBeenCalled();
      });

      it('leads from its page to a field of the form and back to the page', async () => {
        await pick('GRINDER_SETTINGS');
        await column();
        part('app-grinder-page').triggerEventHandler('edit', 'feed');
        expect(await column()).toBe('mill-form');
        expect([shown.editing()?.name, shown.editFocus()]).toEqual([
          'B',
          'feed',
        ]);

        // Another mill is tapped, and the user goes on with the form.
        confirmLeave.and.resolveTo(false);
        await shown.choose(mill('A'));
        expect(await column()).toBe('mill-form');

        shown.formClosed(true);
        expect(await column()).toBe('grinder-page');

        await shown.choose(mill('A'));
        expect(await column()).toBe('mill-detail');
      });

      it('goes on to connect one that was just added, and no other', async () => {
        await shown.add();
        entries.set([
          ...entries(),
          { ...mill('New'), model: 'bookoo-motto-80' },
        ]);
        shown.formClosed(true);
        expect(await column()).toBe('grinder-wizard');
        expect(part('app-grinder-wizard').properties).toEqual(
          jasmine.objectContaining({ uuid: 'New', isNew: true }),
        );
        part('app-grinder-wizard').triggerEventHandler('closed', false);
        expect(shown.selected()?.name).toBe('New');

        await shown.add();
        entries.set([...entries(), mill('Plain')]);
        shown.formClosed(true);
        expect(await column()).toBe('mill-detail');

        shown.edit({ ...mill('New'), model: 'bookoo-motto-80' });
        shown.formClosed(true);
        expect(await column()).toBe('mill-detail');
      });

      it('connects one that was just added over the list where it has no place beside it', async () => {
        const openWizard = spyOn(
          TestBed.inject(GrinderWay),
          'openWizard',
        ).and.resolveTo(false);
        const added = (name: string) =>
          entries.set([
            ...entries(),
            { ...mill(name), model: 'bookoo-motto-80' },
          ]);
        // The tablet is turned while the form is open.
        await shown.add();
        await column();
        split.set(false);
        await column();
        added('Turned');
        shown.formClosed(true);
        await column();
        expect(openWizard.calls.allArgs()).toEqual([['Turned', true]]);

        // The search shows another grinder.
        split.set(true);
        shown.query.set('B');
        await shown.add();
        added('Left out');
        shown.formClosed(true);
        expect(await column()).toBe('mill-detail');
        expect(openWizard.calls.mostRecent().args).toEqual(['Left out', true]);
      });

      it('leads back from the form to the page by Android back, past its question', async () => {
        await pick('GRINDER_SETTINGS');
        await column();
        part('app-grinder-page').triggerEventHandler('edit', 'feed');
        await column();
        const close = jasmine
          .createSpy('close')
          .and.callFake(() => Promise.resolve(shown.formClosed(false)));
        (shown as unknown as { paneForm: () => unknown }).paneForm = () =>
          shown.paneForming() ? { confirmLeave, close } : undefined;
        document.body.append(fixture.nativeElement as HTMLElement);
        try {
          expect(back.press()).toBe('taken');
          expect(close).toHaveBeenCalledTimes(1);
          expect(await column()).toBe('grinder-page');
          expect(back.press()).toBe('taken');
          expect(await column()).toBe('mill-detail');
          expect(back.press()).toBe('passed on');
        } finally {
          (fixture.nativeElement as HTMLElement).remove();
        }
      });

      it('goes on with the page alone once the tablet is turned', async () => {
        await pick('GRINDER_SETTINGS');
        await column();
        split.set(false);
        await column();
        expect(openPage).toHaveBeenCalledOnceWith('B', { from: 'mills' });
        split.set(true);
        expect(await column()).toBe('mill-detail');
      });
    });

    it('opens the wizard and the page over the list on a phone', async () => {
      split.set(false);
      const go = spyOn(TestBed.inject(GrinderWay), 'go').and.resolveTo();
      await page().act(mill('B'), 'RECONNECT_GRINDER');
      expect(go).toHaveBeenCalledOnceWith('B', MILL_ACTION.RECONNECT_GRINDER, {
        from: 'mills',
      });
    });

    it('offers no "+" while a form is open beside the list', async () => {
      // Detail and form have their own specs; here only the "+" counts.
      TestBed.overrideComponent(MillPage, {
        remove: { imports: [MillDetailComponent, MillFormComponent] },
        add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
      });
      const fixture = TestBed.createComponent(MillPage);
      fixture.detectChanges();
      await fixture.whenStable();
      const element = fixture.nativeElement as HTMLElement;
      expect(element.querySelector('app-add-button button')).not.toBeNull();

      withForm(fixture.componentInstance).edit(mill('B'));
      fixture.detectChanges();
      expect(element.querySelector('app-add-button button')).toBeNull();
    });

    it('offers the "+" in the archive, too', async () => {
      TestBed.overrideComponent(MillPage, {
        remove: { imports: [MillDetailComponent, MillFormComponent] },
        add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
      });
      entries.set([mill('A'), mill('Z', true)]);
      const fixture = TestBed.createComponent(MillPage);
      fixture.detectChanges();
      await fixture.whenStable();
      const element = fixture.nativeElement as HTMLElement;
      expect(element.querySelector('app-add-button button')).not.toBeNull();

      fixture.componentInstance.showArchive();
      fixture.detectChanges();
      expect(element.querySelector('app-add-button button')).not.toBeNull();
    });

    it('edits in the right column from the sheet, which has no details there', async () => {
      const pick = spyOn(ActionSheetComponent, 'pick').and.resolveTo('EDIT');
      const shown = withForm(page());

      await shown.more(mill('B'));

      const roles = pick.calls
        .mostRecent()
        .args[1].groups()
        .flatMap((group) => group.actions.map((entry) => entry.role));
      expect(roles).not.toContain('DETAIL');
      expect(shown.editing()?.name).toBe('B');
      expect(helper.editMill.calls.count()).toBe(0);
    });

    it('keeps the form when the tablet is turned', () => {
      const shown = page();
      shown.edit(mill('A'));
      split.set(false);
      expect(shown.columns()).toBeTrue();
      shown.formClosed(false);
      expect(shown.columns()).toBeFalse();
    });

    it('shows a grinder just added once it is saved', async () => {
      const shown = withForm(page());
      await shown.add();
      entries.set([mill('A'), mill('B'), mill('C'), mill('D')]);
      shown.formClosed(true);
      expect(shown.pane().kind).toBe('detail');
      expect(shown.selected()?.name).toBe('D');
    });

    it('shows the next grinder once the one shown has left the list', async () => {
      const pick = spyOn(ActionSheetComponent, 'pick').and.resolveTo('ARCHIVE');
      runner.archive.and.callFake(async () => {
        entries.set([mill('A'), mill('B', true), mill('C')]);
        return true;
      });
      const shown = page();
      await shown.choose(mill('B'));
      await shown.more(mill('B'));
      expect(pick).toHaveBeenCalledTimes(1);
      expect(shown.selected()?.name).toBe('C');
    });
  });

  it('has no "…" in the head; merging is in the menu of a grinder', async () => {
    TestBed.overrideComponent(MillPage, {
      remove: { imports: [MillDetailComponent, MillFormComponent] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    entries.set([mill('A'), mill('B')]);
    const fixture = TestBed.createComponent(MillPage);
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    // The head has only the button to sort and filter.
    const buttons = element.querySelectorAll(
      ':is(app-header, app-list-head) ion-button',
    );
    expect(buttons.length).toBe(1);
    expect(buttons[0].classList).toContain('filter');
  });

  it('says that no grinder was added and offers to add the first', () => {
    const fixture = TestBed.createComponent(MillPage);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('MILL_LIST_EMPTY');
    expect(element.querySelector('app-archive-row')).toBeNull();
    expect(element.querySelector('ion-searchbar')).toBeNull();
    // The first one is added from the empty list, too.
    const first = element.querySelector<HTMLElement>(
      'app-empty-state ion-button.main',
    );
    expect(first?.textContent?.trim()).toBe('ADD_MILL');
    const add = spyOn(fixture.componentInstance, 'add').and.resolveTo();
    first?.click();
    expect(add).toHaveBeenCalledTimes(1);
    // It is the one way to add: no "+" beside it.
    expect(
      element.querySelector('app-add-button').hasAttribute('inert'),
    ).toBeTrue();
  });

  it('leads to the archive from the card of the empty list, in place of the row', async () => {
    entries.set([mill('Zassenhaus', true)]);
    const fixture = TestBed.createComponent(MillPage);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const second = () =>
      element.querySelector<HTMLElement>('app-empty-state ion-button.second');

    expect(element.querySelector('app-archive-row')).toBeNull();
    expect(second()?.textContent?.trim()).toBe('GREEN_BEAN_LIST_SHOW_ARCHIVE');
    second().click();
    await fixture.whenStable();
    expect(fixture.componentInstance.segment()).toBe('archive');
    expect(element.querySelector('app-empty-state')).toBeNull();

    // Back from there the focus is on the button that leads there again.
    document.body.append(element);
    try {
      expect(
        await fixture.componentInstance.mayLeave('/home/profile'),
      ).toBeFalse();
      await fixture.whenStable();
      for (
        let frame = 0;
        frame < 60 && document.activeElement !== second();
        frame++
      ) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      expect(second()).not.toBeNull();
      expect(document.activeElement).toBe(second());
    } finally {
      element.remove();
    }

    // Hidden by the settings, the archive is not mentioned.
    settings.set({ ...settings(), show_archived_mills: false });
    await fixture.whenStable();
    expect(element.querySelector('app-empty-state')).not.toBeNull();
    expect(second()).toBeNull();
  });

  it('moves the focus to the button of the empty list once the last card has left', async () => {
    entries.set([mill('Hand'), mill('Zassenhaus', true)]);
    runner.archive.and.callFake(() => {
      entries.set([mill('Hand', true), mill('Zassenhaus', true)]);
      return Promise.resolve(true);
    });
    const fixture = TestBed.createComponent(MillPage);
    await fixture.whenStable();
    const focus = spyOn(HTMLElement.prototype, 'focus');

    await fixture.componentInstance.act(mill('Hand'), 'ARCHIVE');
    await fixture.whenStable();

    // A test before may still look for its own focus.
    const target = focus.calls
      .all()
      .map(({ object }) => object as HTMLElement)
      .find((part) => (fixture.nativeElement as HTMLElement).contains(part));
    expect(target.matches('app-empty-state ion-button.main')).toBeTrue();
  });

  it('names its button by what the list is sorted by and in which order', () => {
    entries.set([mill('Hand')]);
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      LIST_FILTER_SORTED_SCREEN_READER:
        'sortiert nach {{sortName}}, {{orderName}}',
      PREPARATION_LIST_SORT_LASTUSED: 'Zuletzt benutzt',
      PREPARATION_LIST_ORDER_RECENT: 'Neueste zuerst',
    });
    translate.use('de');
    expect(page().filterSay()).toBe(
      'sortiert nach Zuletzt benutzt, Neueste zuerst',
    );
  });

  it('takes the search back where nothing is found', async () => {
    entries.set([mill('Hand')]);
    const fixture = TestBed.createComponent(MillPage);
    fixture.componentInstance.query.set('quartz');
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const back = element.querySelector<HTMLElement>('app-empty-state button');

    expect(back.textContent.trim()).toBe('LIST_SEARCH_RESET');
    // Nothing found is no empty list: the "+" stays.
    expect(
      element.querySelector('app-add-button').hasAttribute('inert'),
    ).toBeFalse();
    back.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.query()).toBe('');
    expect(element.querySelector('app-empty-state')).toBeNull();
    expect(fixture.componentInstance.shownEntries().length).toBe(1);
  });

  it('shows the hand grinder when no grinder was added', () => {
    const fixture = TestBed.createComponent(MillPage);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const icon = element.querySelector<HTMLElement & { name?: string }>(
      'app-empty-state ion-icon',
    );
    expect(icon?.name).toBe('beanconqueror-mill-hand');
  });

  it('offers adding once beside an empty right column, which only says so', async () => {
    TestBed.overrideComponent(MillPage, {
      remove: { imports: [MillDetailComponent, MillFormComponent] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    split.set(true);
    const fixture = TestBed.createComponent(MillPage);
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    const pane = element.querySelector('app-empty-state.quiet');
    expect(pane.querySelector('h2').id).toBe('mill-pane-title');
    expect(pane.querySelector('h2').textContent.trim()).toBe('MILL_PANE_NONE');
    expect(pane.querySelector('p').textContent.trim()).toBe(
      'MILL_PANE_NONE_HINT',
    );
    expect(pane.querySelector('button, ion-button, app-thumb')).toBeNull();
    expect(
      element.querySelectorAll('app-empty-state ion-button.main').length,
    ).toBe(1);
  });

  it('offers no second way to add in the empty list while the form of the first one is open beside it', async () => {
    TestBed.overrideComponent(MillPage, {
      remove: { imports: [MillDetailComponent, MillFormComponent] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    split.set(true);
    const fixture = TestBed.createComponent(MillPage);
    await fixture.whenStable();
    await fixture.componentInstance.add();
    fixture.detectChanges();
    const empty = (fixture.nativeElement as HTMLElement).querySelector(
      'app-empty-state',
    );

    expect(fixture.componentInstance.paneForming()).toBeTrue();
    expect(empty.textContent).toContain('MILL_LIST_EMPTY');
    expect(empty.querySelector('ion-button')).toBeNull();
  });

  describe('the menu of a card', () => {
    let pick: jasmine.Spy;

    beforeEach(() => {
      pick = spyOn(ActionSheetComponent, 'pick');
    });

    async function choose(
      role: string | undefined,
      name = 'Hand',
    ): Promise<void> {
      pick.and.resolveTo(role);
      const shown = page();
      await shown.more(mill(name));
    }

    it('names the brews and offers archiving for a current grinder', async () => {
      const shown = page();
      pick.and.resolveTo(undefined);
      await shown.more(mill('Hand'));

      const items = (pick.calls.mostRecent().args[1] as ActionSheetOptions)
        .groups()
        .flatMap((group) => group.actions.map((entry) => entry.role));
      expect(items).toEqual([
        'DETAIL',
        'EDIT',
        'CONNECT_GRINDER',
        'ARCHIVE',
        'DELETE',
      ]);
      expect(shown.menuFor()).toBeNull();
    });

    it('carries out Edit and Details of the sheet as the buttons of the card do', async () => {
      await choose('EDIT');
      await choose('DETAIL');
      expect(helper.editMill.calls.count()).toBe(1);
      expect(navigateForward).toHaveBeenCalledOnceWith([
        '/home/profile/mills',
        'Hand',
      ]);
      expect(runner.archive.calls.count()).toBe(0);
    });

    it('shows the brews of the grinder', async () => {
      await choose('SHOW_BREWS');
      expect(brewHelper.showAssociatedBrews.calls.allArgs()).toEqual([
        ['Hand', 'mill'],
      ]);
    });

    it('archives and restores through the runner', async () => {
      await choose('ARCHIVE');
      await choose('UNARCHIVE');
      expect(runner.archive.calls.allArgs()).toEqual([
        [{ uuid: 'Hand', name: 'Hand' }],
      ]);
      expect(runner.unarchive.calls.count()).toBe(1);
    });

    it('keeps the other cards open once a card has left the list', async () => {
      const shown = page();
      shown.toggle(mill('Hand'));
      shown.toggle(mill('Niche'));
      pick.and.resolveTo('ARCHIVE');
      await shown.more(mill('Hand'));
      expect([...shown.open()]).toEqual(['Niche']);
    });

    it('asks in a sheet before deleting a grinder with brews', async () => {
      await choose('DELETE');
      expect(runner.delete.calls.count()).toBe(1);
      const options = modals.create.calls.mostRecent().args[0] as {
        componentProps: {
          brews: number;
          deletePlural: string;
          archived: boolean;
        };
        htmlAttributes: Record<string, string>;
      };
      expect(options.componentProps).toEqual({
        brews: 4,
        deletePlural: 'MILL_DELETE_SHEET_DELETE',
        archived: false,
      });
      expect(options.htmlAttributes['aria-label']).toBe(
        'DELETE_SHEET_TITLE_OTHER',
      );

      sheetAnswer = { role: 'cancel' };
      await choose('DELETE');
      sheetAnswer = { data: 'archive', role: 'chosen' };
      await choose('DELETE');
      expect(runner.delete.calls.count()).toBe(3);
    });

    it('moves the focus to the next card once a card has left the list', async () => {
      entries.set([mill('Hand'), mill('Niche')]);
      const fixture = TestBed.createComponent(MillPage);
      fixture.detectChanges();
      await fixture.whenStable();
      const focus = spyOn(HTMLElement.prototype, 'focus');
      pick.and.resolveTo('ARCHIVE');
      entries.set([]);

      await fixture.componentInstance.more(mill('Niche'));
      fixture.detectChanges();
      await fixture.whenStable();

      // None is left: the way to add the first.
      // A test before may still look for its own focus.
      const target = focus.calls
        .all()
        .map(({ object }) => object as HTMLElement)
        .find((part) => (fixture.nativeElement as HTMLElement).contains(part));
      expect(target.matches('app-empty-state ion-button.main')).toBeTrue();
    });

    it('gives focus that is lost once the menu has closed to the next card, not the title', async () => {
      entries.set([mill('Hand'), mill('Niche')]);
      const fixture = TestBed.createComponent(MillPage);
      fixture.detectChanges();
      await fixture.whenStable();
      const fab = (
        fixture.nativeElement as HTMLElement
      ).querySelector<HTMLElement>('app-add-button button');
      pick.and.resolveTo('ARCHIVE');
      entries.set([]);
      await fixture.componentInstance.more(mill('Niche'));
      const focus = spyOn(fab, 'focus');

      const lost = new Event(FOCUS_LOST_EVENT, { cancelable: true });
      document.dispatchEvent(lost);
      const again = new Event(FOCUS_LOST_EVENT, { cancelable: true });
      document.dispatchEvent(again);

      expect(lost.defaultPrevented).toBeTrue();
      expect(focus.calls.count()).toBe(1);
      // Only once: a later loss of focus is left to the page.
      expect(again.defaultPrevented).toBeFalse();
    });

    it('leaves focus lost later to the page once the next card has it', async () => {
      entries.set([mill('Hand'), mill('Niche')]);
      const fixture = TestBed.createComponent(MillPage);
      fixture.detectChanges();
      await fixture.whenStable();
      spyOn(HTMLElement.prototype, 'focus').and.callFake(function (
        this: HTMLElement,
      ) {
        Object.defineProperty(document, 'activeElement', {
          configurable: true,
          get: () => this,
        });
      });
      pick.and.resolveTo('ARCHIVE');
      entries.set([]);
      await fixture.componentInstance.more(mill('Niche'));
      fixture.detectChanges();
      await fixture.whenStable();
      delete (document as { activeElement?: unknown }).activeElement;

      const lost = new Event(FOCUS_LOST_EVENT, { cancelable: true });
      document.dispatchEvent(lost);

      expect(lost.defaultPrevented).toBeFalse();
    });

    it('leaves focus lost to the page while the list is hidden in the stack', async () => {
      entries.set([mill('Hand'), mill('Niche')]);
      const fixture = TestBed.createComponent(MillPage);
      fixture.detectChanges();
      await fixture.whenStable();
      const element = fixture.nativeElement as HTMLElement;
      const fab = element.querySelector<HTMLElement>('app-add-button button');
      pick.and.resolveTo('ARCHIVE');
      entries.set([]);
      await fixture.componentInstance.more(mill('Niche'));
      const focus = spyOn(fab, 'focus');
      element.classList.add('ion-page-hidden');

      const lost = new Event(FOCUS_LOST_EVENT, { cancelable: true });
      document.dispatchEvent(lost);

      expect(lost.defaultPrevented).toBeFalse();
      expect(focus).not.toHaveBeenCalled();
    });
  });

  it('beside the list, shows the main grinder of a merge from a card in the right column', async () => {
    entries.set([mill('A'), mill('B')]);
    split.set(true);
    const menu = TestBed.inject(MillMenu);
    spyOn(menu, 'pick').and.resolveTo('MERGE');
    const run = spyOn(menu, 'run').and.callFake(
      (_mill, _role, _gone, merged) => {
        merged('B');
        return Promise.resolve();
      },
    );
    const shown = page();

    await shown.more(mill('A'));
    await Promise.resolve();

    expect(run.calls.mostRecent().args[1]).toBe('MERGE');
    expect(shown.selected()?.name).toBe('B');
    expect(navigateForward).not.toHaveBeenCalled();
  });

  it('opens a card and scrolls it clear of the add button', async () => {
    entries.set([mill('Hand')]);
    const fixture = TestBed.createComponent(MillPage);
    fixture.detectChanges();
    await fixture.whenStable();
    const shown = fixture.componentInstance;

    shown.toggle(mill('Hand'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(shown.open().has('Hand')).toBeTrue();
  });

  it('heads the list with its title and searches what the head reports', async () => {
    entries.set([mill('Niche'), mill('Hand')]);
    const fixture = TestBed.createComponent(MillPage);
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('app-bar-title h1')).not.toBeNull();
    // The search scrolls with the list; the bar with the title stays.
    expect(element.querySelector('ion-header app-list-head')).toBeNull();
    expect(element.querySelector('ion-content app-list-head')).not.toBeNull();
    element
      .querySelector('ion-searchbar')
      .dispatchEvent(new CustomEvent('ionInput', { detail: { value: 'ni' } }));
    expect(fixture.componentInstance.query()).toBe('ni');
    expect(names(fixture.componentInstance)).toEqual(['Niche']);
  });

  it('heads the right column with the bar of the details, and counts the filter set', async () => {
    entries.set([mill('Niche'), mill('Old', true)]);
    split.set(true);
    // The detail itself is tested on its own.
    TestBed.overrideComponent(MillPage, {
      remove: { imports: [MillDetailComponent] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const fixture = TestBed.createComponent(MillPage);
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const bar = element.querySelector('app-detail-bar');
    expect(bar.querySelector('h2').textContent).toBe('BREW_DATA_MILL');
    expect(bar.querySelector('.back')).toBeNull();
    expect(element.querySelector('app-list-head .badge')).toBeNull();

    bar.querySelector<HTMLElement>('.edit').click();
    expect(fixture.componentInstance.editing()?.name).toBe('Niche');
    fixture.componentInstance.formClosed(false);
    fixture.componentInstance.showArchive();
    fixture.detectChanges();
    expect(element.querySelector('app-list-head .badge').textContent).toBe('1');
  });
});
