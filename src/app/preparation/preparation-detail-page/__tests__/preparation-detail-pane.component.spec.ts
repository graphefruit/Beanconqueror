import {
  CUSTOM_ELEMENTS_SCHEMA,
  provideZonelessChangeDetection,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { PREPARATION_ACTION } from '../../../../enums/preparations/preparationAction';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { storedPreparation } from '../../../../stores/preparations/__tests__/preparation-fixtures';
import { MachinePower } from '../../../../stores/preparations/preparation-device-rules';
import { PreparationMenu } from '../../preparation-menu';
import { PreparationDetailPaneComponent } from '../preparation-detail-pane.component';
import { PreparationDetailViewComponent } from '../preparation-detail-view.component';

/** What the tests reach of the pane beyond its template. */
interface PaneView {
  power(): MachinePower;
  menuOpen(): boolean;
  act(role: string): Promise<void>;
  more(): Promise<void>;
  switchOn(): Promise<void>;
  fields(): Promise<void>;
}

describe('PreparationDetailPaneComponent', () => {
  let actions: jasmine.SpyObj<PreparationMenu>;
  let editCustomParameters: jasmine.Spy;
  let fixture: ComponentFixture<PreparationDetailPaneComponent>;
  let pane: PaneView;
  const v60 = storedPreparation('a', { name: 'V60 02' });

  beforeEach(async () => {
    actions = jasmine.createSpyObj<PreparationMenu>('PreparationMenu', [
      'pick',
      'run',
      'readPower',
      'powerOf',
      'switchPower',
    ]);
    editCustomParameters = jasmine
      .createSpy('editCustomParameters')
      .and.resolveTo();
    actions.readPower.and.resolveTo('checking');
    actions.run.and.resolveTo(false);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: PreparationMenu, useValue: actions },
        { provide: UIPreparationHelper, useValue: { editCustomParameters } },
      ],
    });
    TestBed.overrideComponent(PreparationDetailPaneComponent, {
      remove: { imports: [PreparationDetailViewComponent] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    fixture = TestBed.createComponent(PreparationDetailPaneComponent);
    fixture.componentRef.setInput('preparation', v60);
    await fixture.whenStable();
    pane = fixture.componentInstance as unknown as PaneView;
  });

  it('has the bar of the details with Edit and "…", and the main action at its foot', async () => {
    const element = fixture.nativeElement as HTMLElement;
    const bar = element.querySelector('ion-header app-detail-bar');
    expect(bar.querySelector('h2').textContent).toBe(
      'BREW_DATA_PREPARATION_METHOD',
    );
    expect(
      [...bar.querySelectorAll('ion-button')].map((one) => one.classList[0]),
    ).toEqual(['edit', 'more']);
    expect(actions.readPower.calls.allArgs()).toEqual([[v60]]);

    const main = element.querySelector<HTMLElement>('ion-footer ion-button');
    expect(main.textContent.trim()).toBe('PREPARATION_ACTION_BREW');
    main.click();
    await fixture.whenStable();
    expect(actions.run.calls.mostRecent().args[1]).toBe('BREW');

    fixture.componentRef.setInput('preparation', { ...v60, finished: true });
    await fixture.whenStable();
    expect(element.querySelector('ion-footer')).toBeNull();
  });

  it('asks the list page to edit, from the bar and from the menu', async () => {
    const edit = jasmine.createSpy('edit');
    fixture.componentInstance.edit.subscribe(edit);
    actions.pick.and.resolveTo(PREPARATION_ACTION.EDIT);

    await pane.act(PREPARATION_ACTION.EDIT);
    await pane.more();

    expect(edit).toHaveBeenCalledTimes(2);
    expect(actions.run.calls.count()).toBe(0);
    expect(pane.menuOpen()).toBeFalse();
  });

  it('asks the list page for a copy, from the menu', async () => {
    const duplicate = jasmine.createSpy('duplicate');
    fixture.componentInstance.duplicate.subscribe(duplicate);
    actions.pick.and.resolveTo(PREPARATION_ACTION.REPEAT);

    await pane.more();

    expect(duplicate).toHaveBeenCalledTimes(1);
    expect(actions.run.calls.count()).toBe(0);
  });

  it('carries out the other actions and reports when the method is gone', async () => {
    const gone = jasmine.createSpy('gone');
    fixture.componentInstance.gone.subscribe(gone);
    actions.run.and.callFake((_preparation, role, leave) => {
      if (role === (PREPARATION_ACTION.ARCHIVE as string)) {
        leave();
      }
      return Promise.resolve(
        role === (PREPARATION_ACTION.TURN_MACHINE_OFF as string),
      );
    });

    await pane.act('BREW');
    await pane.act(PREPARATION_ACTION.ARCHIVE);
    await pane.act(PREPARATION_ACTION.TURN_MACHINE_OFF);

    expect(gone).toHaveBeenCalledTimes(1);
    expect(actions.readPower.calls.count()).toBe(2);
  });

  it('switches the machine on and opens the fields', async () => {
    await pane.switchOn();
    await pane.fields();

    expect(actions.switchPower.calls.allArgs()).toEqual([[v60, 'on']]);
    expect(editCustomParameters.calls.allArgs()).toEqual([[v60]]);
  });

  it('asks again for another method, and shows the state of its machine', async () => {
    actions.powerOf.and.callFake((uuid) => (uuid === 'b' ? 'on' : 'off'));
    fixture.componentRef.setInput('preparation', { ...v60, note: 'other' });
    await fixture.whenStable();
    expect(actions.readPower.calls.count()).toBe(1);
    expect(pane.power()).toBe('off');

    fixture.componentRef.setInput('preparation', storedPreparation('b'));
    await fixture.whenStable();
    expect(actions.readPower.calls.count()).toBe(2);
    expect(pane.power()).toBe('on');
  });
});
