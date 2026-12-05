// Loaded first: preparation.ts and this helper import each other through the
// brew detail page, which needs the finished Preparation class on load.
import '../../../../services/uiPreparationHelper';

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import {
  AlertController,
  IonModalToken,
  ModalController,
} from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { UIAlert } from '../../../../services/uiAlert';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import {
  storedBrew,
  storedPreparation,
} from '../../../../stores/preparations/__tests__/preparation-fixtures';
import { PreparationCommands } from '../../../../stores/preparations/preparation-commands';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { PreparationSortToolsComponent } from '../../preparation-sort-tools/preparation-sort-tools.component';
import { PreparationToolsComponent } from '../preparation-tools.component';

const tool = (name: string, uuid: string, archived = false) => ({
  name,
  archived,
  config: { uuid, unix_timestamp: 1 },
});

describe('PreparationToolsComponent', () => {
  let fixture: ComponentFixture<PreparationToolsComponent>;
  let entries: ReturnType<typeof signal<IPreparation[]>>;
  let commands: jasmine.SpyObj<PreparationCommands>;
  let helper: jasmine.SpyObj<UIPreparationHelper>;
  let createModal: jasmine.Spy;
  let createAlert: jasmine.Spy;
  let dismiss: jasmine.Spy;

  const element = () => fixture.nativeElement as HTMLElement;
  const rows = () =>
    [...element().querySelectorAll('.tool')].map((row) =>
      [...row.children].map((part) => part.textContent?.trim()).join(' '),
    );

  beforeEach(() => {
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
      'edit',
      'saveTool',
    ]);
    commands.edit.and.resolveTo(true);
    commands.saveTool.and.resolveTo(true);
    helper = jasmine.createSpyObj<UIPreparationHelper>('helper', [
      'editPreparationTool',
    ]);
    helper.editPreparationTool.and.resolveTo(true);
    createModal = jasmine.createSpy('create');
    createAlert = jasmine.createSpy('create');
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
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
    expect(rows()).toEqual(['Paper 1 brews', 'Cloth 0 brews']);
    expect(
      element()
        .querySelector('.tool')
        ?.closest('ion-item')
        ?.getAttribute('aria-label'),
    ).toBe('Paper, 1 brews, edit');
    const archive = element().querySelector<HTMLElement>(
      '.archive ion-item[aria-expanded]',
    );
    expect(archive?.textContent?.trim()).toBe('Archive · 1 accessories');

    archive?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(rows()).toContain('Old filter 0 brews');
  });

  it('opens the sheet of an accessory', () => {
    element().querySelector<HTMLElement>('.tool')?.closest('ion-item')?.click();

    expect(helper.editPreparationTool.calls.count()).toBe(1);
    expect(helper.editPreparationTool.calls.mostRecent().args[1].name).toBe(
      'Paper',
    );
  });

  it('stores a new order of the accessories', async () => {
    createModal.and.callFake(
      (options: { componentProps: { preparation: IPreparation } }) =>
        Promise.resolve({
          present: () => Promise.resolve(),
          onWillDismiss: () => {
            options.componentProps.preparation.tools.reverse();
            return Promise.resolve({});
          },
        }),
    );

    await (
      fixture.componentInstance as unknown as { sort(): Promise<void> }
    ).sort();

    expect(createModal.calls.mostRecent().args[0].component).toBe(
      PreparationSortToolsComponent,
    );
    expect(
      commands.edit.calls.mostRecent().args[0].tools.map((t) => t.name),
    ).toEqual(['Old filter', 'Cloth', 'Paper']);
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
});
