// Loaded first: preparation.ts and this helper import each other through the
// brew detail page, which needs the finished Preparation class on load.
import '../../../../services/uiPreparationHelper';

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import {
  AlertController,
  IonModalToken,
  ModalController,
  PopoverController,
} from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import {
  ActionSheetComponent,
  ActionSheetOptions,
} from '../../../../components/ui/action-sheet/action-sheet.component';
import { DeleteSheetComponent } from '../../../../components/ui/delete-sheet/delete-sheet.component';
import { SearchbarNameDirective } from '../../../../directive/searchbar-name.directive';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { IPreparationTool } from '../../../../interfaces/preparation/iPreparationTool';
import { HITS_ANNOUNCE_DELAY_MS } from '../../../../services/a11y/announce-hits';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIToast } from '../../../../services/uiToast';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { DeleteChoice } from '../../../../stores/delete-flow';
import {
  storedBrew,
  storedPreparation,
} from '../../../../stores/preparations/__tests__/preparation-fixtures';
import { PreparationActionRunner } from '../../../../stores/preparations/preparation-action-runner';
import { PreparationCommands } from '../../../../stores/preparations/preparation-commands';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { useRunningClock } from '../../../../test-utils/fake-clock';
import { PreparationSortToolsComponent } from '../../preparation-sort-tools/preparation-sort-tools.component';
import { PreparationToolsComponent } from '../preparation-tools.component';

const tool = (name: string, uuid: string, archived = false) => ({
  name,
  archived,
  config: { uuid, unix_timestamp: 1 },
});

describe('PreparationToolsComponent', () => {
  useRunningClock();

  let fixture: ComponentFixture<PreparationToolsComponent>;
  let entries: ReturnType<typeof signal<IPreparation[]>>;
  let commands: jasmine.SpyObj<PreparationCommands>;
  let helper: jasmine.SpyObj<UIPreparationHelper>;
  let createModal: jasmine.Spy;
  let createAlert: jasmine.Spy;
  let dismiss: jasmine.Spy;
  let runner: jasmine.SpyObj<PreparationActionRunner>;
  let hidden: ReturnType<typeof signal<ReadonlySet<string>>>;
  let announce: jasmine.Spy;

  const element = () => fixture.nativeElement as HTMLElement;
  const rows = () =>
    [...element().querySelectorAll('.tool')].map((row) =>
      [...row.children].map((part) => part.textContent?.trim()).join(' '),
    );

  beforeEach(() => {
    announce = jasmine.createSpy('announce');
    entries = signal([
      storedPreparation('p1', {
        tools: [
          tool('Paper', 't1'),
          tool('Cloth', 't2'),
          tool('Old filter', 't3', true),
        ],
      }),
    ]);
    commands = jasmine.createSpyObj<PreparationCommands>('commands', [
      'sortTools',
      'saveTool',
    ]);
    commands.sortTools.and.resolveTo(true);
    commands.saveTool.and.resolveTo(true);
    helper = jasmine.createSpyObj<UIPreparationHelper>('helper', [
      'editPreparationTool',
    ]);
    helper.editPreparationTool.and.resolveTo(true);
    createModal = jasmine.createSpy('create');
    createAlert = jasmine.createSpy('create');
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    hidden = signal<ReadonlySet<string>>(new Set());
    runner = jasmine.createSpyObj<PreparationActionRunner>(
      'runner',
      ['archiveTool', 'deleteTool'],
      { hidden },
    );
    runner.archiveTool.and.resolveTo(true);
    runner.deleteTool.and.resolveTo('deleted');
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: PreparationStore, useValue: { entries } },
        { provide: PreparationCommands, useValue: commands },
        { provide: UIPreparationHelper, useValue: helper },
        {
          provide: BrewUsageStore,
          useValue: {
            storedBrewsOf: () => [
              storedBrew('b1', 1, {
                method_of_preparation: 'p1',
                method_of_preparation_tools: ['t1'],
              }),
            ],
          },
        },
        { provide: ModalController, useValue: { create: createModal } },
        { provide: AlertController, useValue: { create: createAlert } },
        { provide: IonModalToken, useValue: { dismiss } },
        { provide: UIAlert, useValue: {} },
        { provide: PreparationActionRunner, useValue: runner },
        { provide: PopoverController, useValue: {} },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
        { provide: UIToast, useValue: { undoSeconds: () => 8 } },
        { provide: Announcer, useValue: { announce } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    fixture = TestBed.createComponent(PreparationToolsComponent);
    fixture.componentRef.setInput('uuid', 'p1');
    fixture.detectChanges();
  });

  it('lists the current accessories with their brews, the archived ones behind a row', async () => {
    expect(rows()).toEqual(['Paper 1 brew', 'Cloth 0 brews']);
    expect(element().querySelector('.tool')?.getAttribute('aria-label')).toBe(
      'Paper, 1 brew, edit',
    );
    const archive = element().querySelector<HTMLElement>(
      '.archive ion-item[aria-expanded]',
    );
    expect(archive?.textContent?.trim()).toBe('Archive · 1 accessory');

    archive?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(rows()).toContain('Old filter 0 brews');
  });

  it('offers a search from 9 accessories on, archived ones included, which finds them in every state', async () => {
    const tools = (count: number) =>
      Array.from({ length: count }, (_, at) =>
        tool(`Filter ${at + 1}`, `t${at + 1}`, at === 0),
      );
    entries.set([storedPreparation('p1', { tools: tools(8) })]);
    fixture.detectChanges();
    expect(element().querySelector('ion-searchbar')).toBeNull();

    entries.set([
      storedPreparation('p1', {
        tools: [...tools(8), tool('Metal', 't9')],
      }),
    ]);
    fixture.detectChanges();
    const search =
      element().querySelector<HTMLIonSearchbarElement>('ion-searchbar');
    expect(search).not.toBeNull();
    expect(search.placeholder).toBe('Search');
    expect(
      fixture.debugElement
        .query(By.directive(SearchbarNameDirective))
        ?.injector.get(SearchbarNameDirective)
        .searchName(),
    ).toBe('Search accessories');

    search.dispatchEvent(
      new CustomEvent('ionInput', { detail: { value: 'filter 1' } }),
    );
    await fixture.whenStable();
    fixture.detectChanges();
    // The archived "Filter 1" shows among the hits without opening the archive.
    expect(rows()).toEqual(['Filter 1 1 brew']);
    // Its row is then only their title: no button that would not close.
    expect(
      element().querySelector('.archive ion-item[aria-expanded]'),
    ).toBeNull();
    expect(element().querySelector('.archive h2')?.textContent?.trim()).toBe(
      'Archive · 1 accessory',
    );
    await new Promise((done) => setTimeout(done, HITS_ANNOUNCE_DELAY_MS + 50));
    expect(announce).toHaveBeenCalledWith('1 result');

    search.dispatchEvent(
      new CustomEvent('ionInput', { detail: { value: 'grinder' } }),
    );
    await fixture.whenStable();
    fixture.detectChanges();
    expect(element().querySelector('.none')?.textContent?.trim()).toBe(
      'No accessory matches “grinder”.',
    );
    await new Promise((done) => setTimeout(done, HITS_ANNOUNCE_DELAY_MS + 50));
    expect(announce).toHaveBeenCalledWith('No accessory matches “grinder”.');
  });

  it('opens the sheet of an accessory', () => {
    element().querySelector<HTMLElement>('.tool')?.click();

    expect(helper.editPreparationTool.calls.count()).toBe(1);
    expect(helper.editPreparationTool.calls.mostRecent().args[1].name).toBe(
      'Paper',
    );
  });

  it('stores the order the dialog closes with, only when it changed', async () => {
    const closeWith = (reorder?: (tools: IPreparationTool[]) => void) =>
      createModal.and.callFake(
        (options: { componentProps: { preparation: IPreparation } }) => {
          const given = options.componentProps.preparation;
          // The dialog must leave what it is given as it is.
          Object.freeze(given.tools);
          return Promise.resolve({
            present: () => Promise.resolve(),
            onWillDismiss: () => {
              if (!reorder) {
                return Promise.resolve({});
              }
              const tools = [...given.tools];
              reorder(tools);
              return Promise.resolve({ data: tools });
            },
          });
        },
      );
    const sort = () =>
      (
        fixture.componentInstance as unknown as { sort(): Promise<void> }
      ).sort();

    closeWith();
    await sort();
    closeWith(() => undefined);
    await sort();
    expect(commands.sortTools.calls.count()).toBe(0);

    closeWith((tools) => tools.reverse());
    await sort();

    expect(createModal.calls.mostRecent().args[0].component).toBe(
      PreparationSortToolsComponent,
    );
    expect(commands.sortTools.calls.allArgs()).toEqual([
      ['p1', ['t3', 't2', 't1']],
    ]);
  });

  it('adds a named accessory and ignores an empty name', async () => {
    const answer = (name: string, role = 'confirm') =>
      createAlert.and.resolveTo({
        present: () => Promise.resolve(),
        onWillDismiss: () =>
          Promise.resolve({ data: { values: { name } }, role }),
      });
    const add = () =>
      (
        fixture.componentInstance as unknown as { addTool(): Promise<void> }
      ).addTool();

    answer('  ');
    await add();
    answer('Kettle', 'cancel');
    await add();
    answer(' Kettle ');
    await add();

    expect(commands.saveTool.calls.allArgs()).toEqual([
      ['p1', jasmine.objectContaining({ name: 'Kettle', archived: false })],
    ]);
  });

  it('goes back to the form', () => {
    element()
      .querySelector<HTMLElement>('ion-buttons[slot="start"] ion-button')
      ?.click();

    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'closed');
  });

  describe('menu of a row', () => {
    let pick: jasmine.Spy;

    const roles = (options: ActionSheetOptions) =>
      options
        .groups()
        .flatMap((group) => group.actions.map((entry) => entry.role));

    const more = (index: number) =>
      element().querySelectorAll<HTMLElement>('ion-button.more')[index];

    async function choose(index: number, role: string | undefined) {
      pick.and.resolveTo(role);
      more(index).click();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    beforeEach(() => {
      pick = spyOn(ActionSheetComponent, 'pick');
    });

    it('names its More after the accessory and offers edit, archive and delete', async () => {
      expect(more(0).getAttribute('aria-label')).toBe('More actions for Paper');

      await choose(0, undefined);

      const options = pick.calls.mostRecent().args[1] as ActionSheetOptions;
      expect(options.title).toBe('Paper');
      expect(roles(options)).toEqual(['EDIT', 'ARCHIVE', 'DELETE']);
      expect(runner.archiveTool.calls.count()).toBe(0);
    });

    it('opens the sheet of the accessory to edit it', async () => {
      await choose(1, 'EDIT');

      expect(helper.editPreparationTool.calls.mostRecent().args[1].name).toBe(
        'Cloth',
      );
    });

    it('archives an accessory', async () => {
      await choose(0, 'ARCHIVE');

      expect(runner.archiveTool.calls.allArgs()).toEqual([
        ['p1', jasmine.objectContaining({ name: 'Paper' }), true],
      ]);
    });

    it('brings an archived accessory back', async () => {
      element()
        .querySelector<HTMLElement>('.archive ion-item[aria-expanded]')
        ?.click();
      fixture.detectChanges();

      await choose(2, 'UNARCHIVE');

      expect(
        roles(pick.calls.mostRecent().args[1] as ActionSheetOptions),
      ).toEqual(['EDIT', 'UNARCHIVE', 'DELETE']);
      expect(runner.archiveTool.calls.allArgs()).toEqual([
        ['p1', jasmine.objectContaining({ name: 'Old filter' }), false],
      ]);
    });

    it('deletes with the brews of the accessory, asked on the sheet', async () => {
      const ask = spyOn(DeleteSheetComponent, 'ask').and.resolveTo('delete');

      await choose(0, 'DELETE');

      const [preparation, tool, brews, askDelete] =
        runner.deleteTool.calls.mostRecent().args;
      expect(preparation).toBe('p1');
      expect(tool.name).toBe('Paper');
      expect(brews()).toBe(1);
      expect(await askDelete(1)).toBe('delete' as DeleteChoice);
      expect(ask.calls.mostRecent().args[3]).toEqual({
        brews: 1,
        deletePlural: 'PREPARATION_TOOL_DELETE_SHEET_DELETE',
        titlePlural: 'PREPARATION_TOOL_DELETE_SHEET_TITLE',
        textPlural: 'PREPARATION_TOOL_DELETE_SHEET_TEXT',
        params: { name: 'Paper', seconds: 8 },
        archived: false,
      });
    });

    it('leaves out an accessory while its deletion can be undone', () => {
      hidden.set(new Set(['t1']));
      fixture.detectChanges();

      expect(rows()).toEqual(['Cloth 0 brews']);
    });
  });
});
