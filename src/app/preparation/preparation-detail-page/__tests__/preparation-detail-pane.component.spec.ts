import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TranslateModule } from '@ngx-translate/core';

import { PREPARATION_ACTION } from '../../../../enums/preparations/preparationAction';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { storedPreparation } from '../../../../stores/preparations/__tests__/preparation-fixtures';
import { MachinePower } from '../../../../stores/preparations/preparation-device-rules';
import { PreparationMenu } from '../../preparation-menu';
import { PreparationDetailPaneComponent } from '../preparation-detail-pane.component';
import { PreparationDetailViewComponent } from '../preparation-detail-view.component';

/** What the tests reach of the pane beyond its template. */
interface PaneView {
  bar(): { id: string; label: string }[];
  power(): MachinePower;
  menuOpen(): boolean;
  act(role: string): Promise<void>;
  more(event: MouseEvent): Promise<void>;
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
      'switchPower',
    ]);
    editCustomParameters = jasmine
      .createSpy('editCustomParameters')
      .and.resolveTo();
    actions.readPower.and.resolveTo('checking');
    actions.run.and.resolveTo(false);
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideZonelessChangeDetection(),
        { provide: PreparationMenu, useValue: actions },
        { provide: UIPreparationHelper, useValue: { editCustomParameters } },
      ],
    });
    TestBed.overrideComponent(PreparationDetailPaneComponent, {
      remove: { imports: [PreparationDetailViewComponent] },
    });
    TestBed.overrideTemplate(PreparationDetailPaneComponent, '');
    fixture = TestBed.createComponent(PreparationDetailPaneComponent);
    fixture.componentRef.setInput('preparation', v60);
    await fixture.whenStable();
    pane = fixture.componentInstance as unknown as PaneView;
  });

  it('has the bar Edit · Brew before More', () => {
    expect(pane.bar().map((place) => place.label)).toEqual([
      'EDIT',
      'PREPARATION_ACTION_BREW',
    ]);
    expect(actions.readPower.calls.allArgs()).toEqual([[v60]]);
  });

  it('asks the list page to edit, from the bar and from the menu', async () => {
    const edit = jasmine.createSpy('edit');
    fixture.componentInstance.edit.subscribe(edit);
    actions.pick.and.resolveTo(PREPARATION_ACTION.EDIT);

    await pane.act(PREPARATION_ACTION.EDIT);
    await pane.more(new MouseEvent('click'));

    expect(edit).toHaveBeenCalledTimes(2);
    expect(actions.run.calls.count()).toBe(0);
    expect(pane.menuOpen()).toBeFalse();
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

  it('asks again for another method, and keeps the state of the method shown', async () => {
    let answerFirst: (power: MachinePower) => void = () => undefined;
    actions.readPower.and.returnValues(
      new Promise<MachinePower>((resolve) => (answerFirst = resolve)),
      Promise.resolve('on'),
    );
    fixture.componentRef.setInput('preparation', { ...v60, note: 'other' });
    await fixture.whenStable();
    expect(actions.readPower.calls.count()).toBe(1);

    fixture.componentRef.setInput('preparation', storedPreparation('b'));
    await fixture.whenStable();
    fixture.componentRef.setInput('preparation', storedPreparation('c'));
    await fixture.whenStable();
    answerFirst('offline');
    await Promise.resolve();

    expect(actions.readPower.calls.count()).toBe(3);
    expect(pane.power()).toBe('on');
  });
});
