import { Component } from '@angular/core';

import { ModalController, ModalOptions } from '@ionic/angular';

import {
  openMachineSheet,
  SHEET_DONE,
} from '../../../../app/preparation/machine/machine-sheet';
import {
  closeSrSheet,
  openSrSheet,
  SR_APPLY,
} from '../../../../app/sanremo/sr-sheet';
import {
  CHOSEN_ROLE,
  openChosen,
} from '../../choice-sheet/choice-sheet.component';
import { closeSheet, openSheet } from '../open-sheet';

@Component({ selector: 'app-test-sheet', template: '' })
class TestSheetComponent {}

/** A modal controller that records what it creates and closes as told. */
function fakeModals(result: { data?: unknown; role?: string }) {
  const created: ModalOptions[] = [];
  const shown = document.createElement('div');
  const present = jasmine.createSpy('present').and.resolveTo();
  const controller = {
    create: (options: ModalOptions) => {
      created.push(options);
      return Promise.resolve({
        present,
        querySelector: (selector: string) => shown.querySelector(selector),
        onWillDismiss: () => Promise.resolve(result),
      });
    },
  } as unknown as ModalController;
  return { controller, created, shown, present };
}

describe('openSheet', () => {
  it('opens as high as its content on a phone, named by its label', async () => {
    const modals = fakeModals({ data: 4, role: 'apply' });

    const result = await openSheet<number>(modals.controller, {
      component: TestSheetComponent,
      props: { a: 1 },
      tablet: false,
      label: 'Title',
    });

    expect(result).toEqual({ data: 4, role: 'apply' });
    expect(modals.created[0]).toEqual({
      component: TestSheetComponent,
      cssClass: 'bq-sheet',
      breakpoints: [0, 1],
      initialBreakpoint: 1,
      handleBehavior: 'none',
      componentProps: { a: 1 },
      htmlAttributes: { 'aria-label': 'Title' },
    });
    expect(modals.present).toHaveBeenCalledTimes(1);
  });

  it('opens a centred dialog on a tablet, without a name of its own', async () => {
    const modals = fakeModals({});

    await openSheet(modals.controller, {
      component: TestSheetComponent,
      props: {},
      tablet: true,
    });

    expect(modals.created[0]).toEqual({
      component: TestSheetComponent,
      cssClass: 'bq-sheet',
      componentProps: {},
    });
  });

  it('opens tall and, on a tablet, wide when asked', async () => {
    const modals = fakeModals({});

    await openSheet(modals.controller, {
      component: TestSheetComponent,
      props: {},
      tablet: true,
      tall: true,
      wide: true,
    });

    expect(modals.created[0].cssClass).toEqual([
      'bq-sheet',
      'bq-sheet--tall',
      'bq-sheet--wide',
    ]);
  });

  it('only dims what lies behind a sheet that changes it', async () => {
    const modals = fakeModals({});

    await openSheet(modals.controller, {
      component: TestSheetComponent,
      props: {},
      tablet: true,
      seeThrough: true,
    });

    expect(modals.created[0].cssClass).toEqual([
      'bq-sheet',
      'bq-sheet--see-through',
    ]);
  });

  it('closes once there is nothing to choose any more, also while it still opens', async () => {
    const roles: (string | undefined)[] = [];
    const opened = async (end: AbortSignal) => {
      let closes: (role?: string) => void;
      const closed = new Promise<object>(
        (resolve) => (closes = (role) => resolve({ role })),
      );
      const { controller } = fakeModals({});
      const create = controller.create.bind(controller);
      spyOn(controller, 'create').and.callFake(async (options) =>
        Object.assign(await create(options), {
          onWillDismiss: () => closed as never,
          dismiss: (_data: unknown, role?: string) => {
            closes(role);
            return Promise.resolve(true);
          },
        }),
      );
      const { role } = await openSheet(controller, {
        component: TestSheetComponent,
        props: {},
        tablet: false,
        end,
      });
      roles.push(role);
    };

    const later = new AbortController();
    const open = opened(later.signal);
    await new Promise((resolve) => setTimeout(resolve));
    expect(roles).toEqual([]);
    later.abort();
    await open;
    await opened(AbortSignal.abort());

    expect(roles).toEqual(['cancel', 'cancel']);
  });

  it('passes the guard against closing on', async () => {
    const modals = fakeModals({});
    const canDismiss = () => Promise.resolve(false);

    await openSheet(modals.controller, {
      component: TestSheetComponent,
      props: {},
      tablet: true,
      canDismiss,
    });

    expect(modals.created[0].canDismiss).toBe(canDismiss);
  });

  it('focuses the control marked data-sr-focus only when asked', async () => {
    const modals = fakeModals({});
    const marked = document.createElement('div');
    marked.setAttribute('data-sr-focus', '');
    const field = document.createElement('input');
    marked.appendChild(field);
    modals.shown.appendChild(marked);
    document.body.appendChild(modals.shown);
    const options = {
      component: TestSheetComponent,
      props: {},
      tablet: false,
    };

    try {
      await openSheet(modals.controller, options);
      expect(document.activeElement).not.toBe(field);

      await openSheet(modals.controller, { ...options, focus: true });
      expect(document.activeElement).toBe(field);
    } finally {
      modals.shown.remove();
    }
  });

  it('focuses the native button of a marked Ionic button', async () => {
    const modals = fakeModals({});
    const marked = document.createElement('div');
    marked.setAttribute('data-sr-focus', '');
    const inner = document.createElement('button');
    marked.attachShadow({ mode: 'open' }).appendChild(inner);
    modals.shown.appendChild(marked);
    document.body.appendChild(modals.shown);

    try {
      await openSheet(modals.controller, {
        component: TestSheetComponent,
        props: {},
        tablet: false,
        focus: true,
      });
      expect(marked.shadowRoot?.activeElement).toBe(inner);
    } finally {
      modals.shown.remove();
    }
  });

  it('focuses the title of the sheet when asked', async () => {
    const modals = fakeModals({});
    const title = document.createElement('h1');
    title.tabIndex = -1;
    modals.shown.appendChild(title);
    document.body.appendChild(modals.shown);

    try {
      await openSheet(modals.controller, {
        component: TestSheetComponent,
        props: {},
        tablet: false,
        focus: 'title',
      });
      expect(document.activeElement).toBe(title);
    } finally {
      modals.shown.remove();
    }
  });

  it('opens without focus when nothing is marked', async () => {
    const modals = fakeModals({ role: 'cancel' });

    const result = await openSheet(modals.controller, {
      component: TestSheetComponent,
      props: {},
      tablet: false,
      focus: true,
    });

    expect(result).toEqual({ data: undefined, role: 'cancel' });
  });
});

describe('closeSheet', () => {
  it('closes the modal the element sits in, by default without an answer', async () => {
    const modal = document.createElement('ion-modal');
    const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    (modal as unknown as { dismiss: typeof dismiss }).dismiss = dismiss;
    const button = document.createElement('button');
    modal.appendChild(button);

    await closeSheet(button, 3, 'apply');
    await closeSheet(button);

    expect(dismiss.calls.allArgs()).toEqual([
      [3, 'apply'],
      [undefined, 'cancel'],
    ]);
  });

  it('does nothing outside a modal or without an element', async () => {
    await expectAsync(
      closeSheet(document.createElement('button'), 1),
    ).toBeResolved();
    await expectAsync(closeSheet(null)).toBeResolved();
  });
});

describe('sheet wrappers', () => {
  it('openChosen resolves the value only when it was chosen', async () => {
    const chosen = fakeModals({ data: 'LIGHT', role: CHOSEN_ROLE });
    const closed = fakeModals({ data: 'LIGHT', role: 'cancel' });

    expect(
      await openChosen(chosen.controller, false, TestSheetComponent, {}),
    ).toBe('LIGHT');
    expect(chosen.created[0].htmlAttributes).toBeUndefined();
    expect(
      await openChosen(closed.controller, true, TestSheetComponent, {}, 'Name'),
    ).toBeUndefined();
    expect(closed.created[0].htmlAttributes).toEqual({ 'aria-label': 'Name' });
  });

  it('opens an alert dialog named after its title', async () => {
    const modals = fakeModals({ role: 'cancel' });

    await openSheet(modals.controller, {
      component: TestSheetComponent,
      props: {},
      tablet: true,
      label: 'No text found',
      alert: true,
    });

    expect(modals.created[0].htmlAttributes).toEqual({
      'aria-label': 'No text found',
      role: 'alertdialog',
    });
  });

  it('openMachineSheet resolves the answer only when it was done', async () => {
    const done = fakeModals({ data: 'forget', role: SHEET_DONE });
    const closed = fakeModals({ data: 'forget', role: 'cancel' });

    expect(
      await openMachineSheet(
        done.controller,
        false,
        TestSheetComponent,
        {},
        'M',
      ),
    ).toBe('forget');
    expect(done.created[0].htmlAttributes).toEqual({ 'aria-label': 'M' });
    expect(
      await openMachineSheet(
        closed.controller,
        false,
        TestSheetComponent,
        {},
        'M',
      ),
    ).toBeUndefined();
  });

  it('openSrSheet resolves the role, keeps the closing guard and focuses', async () => {
    const modals = fakeModals({ data: 2, role: SR_APPLY });
    const marked = document.createElement('input');
    marked.setAttribute('data-sr-focus', '');
    modals.shown.appendChild(marked);
    document.body.appendChild(modals.shown);
    const canDismiss = () => Promise.resolve(false);

    try {
      const result = await openSrSheet(
        modals.controller,
        false,
        TestSheetComponent,
        {},
        'Stage',
        { canDismiss },
      );

      expect(result).toEqual({ data: 2, role: SR_APPLY });
      expect(modals.created[0].canDismiss).toBe(canDismiss);
      expect(modals.created[0].htmlAttributes).toEqual({
        'aria-label': 'Stage',
      });
      expect(document.activeElement).toBe(marked);
    } finally {
      modals.shown.remove();
    }
  });

  it('closeSrSheet closes the sheet the element sits in', async () => {
    const modal = document.createElement('ion-modal');
    const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    (modal as unknown as { dismiss: typeof dismiss }).dismiss = dismiss;
    const button = document.createElement('button');
    modal.appendChild(button);

    await closeSrSheet(button, 5, SR_APPLY);

    expect(dismiss).toHaveBeenCalledOnceWith(5, SR_APPLY);
  });
});
