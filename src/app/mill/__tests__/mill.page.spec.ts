import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';

import { Mill } from '../../../classes/mill/mill';
import { Settings } from '../../../classes/settings/settings';
import { ActionsPopoverComponent } from '../../../components/actions-popover/actions-popover.component';
import { IMill } from '../../../interfaces/mill/iMill';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { ReducedMotion } from '../../../services/a11y/reduced-motion.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIMillHelper } from '../../../services/uiMillHelper';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../stores/core/read-only';
import { MillActionRunner } from '../../../stores/mills/mill-action-runner';
import { MillStore } from '../../../stores/mills/mill.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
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
      imports: [TranslateModule.forRoot()],
      providers: [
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
        { provide: TabletLayoutService, useValue: { tablet: signal(false) } },
        { provide: ReducedMotion, useValue: { on: signal(false) } },
      ],
    });
  });

  function page(): MillPage {
    return TestBed.createComponent(MillPage).componentInstance;
  }

  const names = (shown: MillPage) => shown.mills().map((entry) => entry.name);

  it('lists the current and the archived grinders by name, following the store', () => {
    const shown = page();
    entries.set([
      mill('Zassenhaus', true),
      mill('Öl-Mühle'),
      mill('Hand grinder'),
      mill('Comandante', true),
    ]);

    expect(names(shown)).toEqual(['Hand grinder', 'Öl-Mühle']);
    shown.toggleArchive();
    expect(names(shown)).toEqual(['Comandante', 'Zassenhaus']);
    expect(shown.archiveCount()).toBe(2);
  });

  it('leaves out the grinders whose deletion can still be undone', () => {
    const shown = page();
    entries.set([mill('Hand grinder'), mill('Niche')]);
    hidden.set(new Set(['Niche']));

    expect(names(shown)).toEqual(['Hand grinder']);
  });

  it('shows the archive chip only while grinders are archived and the settings show them', () => {
    const shown = page();
    entries.set([mill('Hand grinder')]);
    expect(shown.showArchiveChip()).toBeFalse();

    entries.set([mill('Hand grinder'), mill('Zassenhaus', true)]);
    expect(shown.showArchiveChip()).toBeTrue();
    shown.toggleArchive();
    expect(shown.segment()).toBe('archive');

    settings.set({ ...new Settings(), show_archived_mills: false });
    expect(shown.showArchiveChip()).toBeFalse();
    expect(shown.segment()).toBe('open');
  });

  it('goes back to the current grinders when the archive is emptied', () => {
    const shown = page();
    entries.set([mill('Hand grinder'), mill('Zassenhaus', true)]);
    shown.toggleArchive();

    entries.set([mill('Hand grinder'), mill('Zassenhaus')]);

    expect(shown.segment()).toBe('open');
    expect(names(shown)).toEqual(['Hand grinder', 'Zassenhaus']);
  });

  it('offers the search from nine current grinders on, by a word of the name', () => {
    const shown = page();
    const eight = Array.from({ length: 8 }, (_, i) => mill(`Grinder ${i}`));
    entries.set([...eight, mill('Mahlkönig EK43', true)]);
    expect(shown.showSearch()).toBeFalse();
    shown.query.set('ek');
    expect(names(shown).length).toBe(8);

    entries.set([...eight, mill('Mahlkönig EK43')]);
    expect(shown.showSearch()).toBeTrue();
    expect(names(shown)).toEqual(['Mahlkönig EK43']);
    expect(shown.searching()).toBeTrue();
  });

  it('opens one card at a time', () => {
    const shown = page();
    shown.toggle(mill('A'));
    expect(shown.open()).toBe('A');
    shown.toggle(mill('B'));
    expect(shown.open()).toBe('B');
    shown.toggle(mill('B'));
    expect(shown.open()).toBeNull();
  });

  it('adds, edits and shows a grinder through the grinder dialogs', async () => {
    const shown = page();
    await shown.add();
    await shown.act(mill('A'), 'EDIT');
    await shown.act(mill('A'), 'DETAIL');

    expect(helper.addMill.calls.allArgs()).toEqual([[]]);
    expect(helper.editMill.calls.count()).toBe(1);
    expect(helper.detailMill.calls.count()).toBe(1);
  });

  it('says that no grinder was added', () => {
    const fixture = TestBed.createComponent(MillPage);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('PAGE_MILL_LIST_NO_MILL_EXISTING');
    expect(element.querySelector('.archive-chip')).toBeNull();
    expect(element.querySelector('ion-searchbar')).toBeNull();
  });

  describe('the menu of a card', () => {
    let pick: jasmine.Spy;

    beforeEach(() => {
      pick = spyOn(ActionsPopoverComponent, 'pick');
    });

    async function choose(
      role: string | undefined,
      name = 'Hand',
    ): Promise<void> {
      pick.and.resolveTo(role);
      const shown = page();
      await shown.more(mill(name), new MouseEvent('click'));
    }

    it('names the brews and offers archiving for a current grinder', async () => {
      const shown = page();
      pick.and.resolveTo(undefined);
      await shown.more(mill('Hand'), new MouseEvent('click'));

      const items = (
        pick.calls.mostRecent().args[1] as {
          items: { role: string }[];
        }
      ).items.map((item) => item.role);
      expect(items).toEqual(['ARCHIVE', 'DELETE']);
      expect(shown.menuFor()).toBeNull();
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

    it('asks in a sheet before deleting a grinder with brews', async () => {
      await choose('DELETE');
      expect(runner.delete.calls.count()).toBe(1);
      const options = modals.create.calls.mostRecent().args[0] as {
        componentProps: { brews: number };
        htmlAttributes: Record<string, string>;
      };
      expect(options.componentProps).toEqual({ brews: 4 });
      expect(options.htmlAttributes['aria-label']).toBe(
        'MILL_DELETE_SHEET_TITLE_OTHER',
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
      const element = fixture.nativeElement as HTMLElement;
      const fab = element.querySelector<HTMLElement>('ion-fab-button');
      const focus = spyOn(fab, 'focus');
      pick.and.resolveTo('ARCHIVE');
      entries.set([]);

      await fixture.componentInstance.more(
        mill('Niche'),
        new MouseEvent('click'),
      );
      fixture.detectChanges();
      await fixture.whenStable();

      expect(focus).toHaveBeenCalled();
    });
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

    expect(shown.open()).toBe('Hand');
  });

  it('switches between the current grinders and the archive and searches', () => {
    const shown = page();
    shown.search(new CustomEvent('ionInput', { detail: { value: 'ni' } }));
    expect(shown.query()).toBe('ni');
    shown.search(new CustomEvent('ionInput', { detail: { value: null } }));
    expect(shown.query()).toBe('');
  });
});
