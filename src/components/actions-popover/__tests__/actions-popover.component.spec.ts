import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import {
  ActionsPopoverComponent,
  popoverAction,
} from '../actions-popover.component';

describe('ActionsPopoverComponent', () => {
  const items = [
    popoverAction({ role: 'EDIT', translationKey: 'EDIT', icon: 'edit' }),
    popoverAction({ role: 'DELETE', translationKey: 'DELETE', icon: 'delete' }),
  ];

  /** Shows the menu, which is then closed with this role. */
  async function closedWith(role: string | undefined) {
    const present = jasmine.createSpy('present').and.resolveTo();
    const create = jasmine.createSpy('create').and.resolveTo({
      present,
      onWillDismiss: () => Promise.resolve({ role }),
    });

    const picked = await ActionsPopoverComponent.pick(
      { create } as unknown as ModalController,
      { id: 'menu', items, breakpoints: [0, 1], initialBreakpoint: 1 },
    );

    expect(present).toHaveBeenCalledTimes(1);
    return picked;
  }

  it('resolves the action chosen in the menu', async () => {
    expect(await closedWith('DELETE')).toBe('DELETE');
  });

  // Ionic closes with 'backdrop' on a tap beside the menu, on Escape and on
  // the back button, and with 'gesture' when the menu is pulled down.
  for (const role of ['backdrop', 'gesture', undefined]) {
    it(`resolves no action for a menu closed with ${role}`, async () => {
      expect(await closedWith(role)).toBeUndefined();
    });
  }

  it('keeps the drag handle out of reach where the sheet has one height only', async () => {
    const create = jasmine.createSpy('create').and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({ role: 'backdrop' }),
    });
    const modalController = { create } as unknown as ModalController;

    await ActionsPopoverComponent.pick(modalController, {
      id: 'menu',
      items,
      breakpoints: [0, 0.45],
      initialBreakpoint: 0.45,
    });
    await ActionsPopoverComponent.pick(modalController, {
      id: 'menu',
      items,
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 0.75,
    });

    expect(
      create.calls
        .allArgs()
        .map(
          ([options]) =>
            (options as { handleBehavior?: string }).handleBehavior,
        ),
    ).toEqual(['none', 'cycle']);
  });

  it('takes the name of the button that opened it', async () => {
    const create = jasmine.createSpy('create').and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({ role: 'backdrop' }),
    });
    const button = document.createElement('button');
    button.setAttribute('aria-label', 'Options for Alpha Filter');
    let picked: Promise<string | undefined>;
    button.addEventListener('click', (event) => {
      picked = ActionsPopoverComponent.pick(
        { create } as unknown as ModalController,
        {
          id: 'menu',
          items,
          breakpoints: [0, 1],
          initialBreakpoint: 1,
          openedBy: event,
        },
      );
    });

    button.click();
    await picked;

    expect(create.calls.mostRecent().args[0].htmlAttributes).toEqual({
      'aria-label': 'Options for Alpha Filter',
    });
  });

  // Ionic leaves aria-label="" on the host once it has moved a changed label.
  for (const hostLabel of [null, '']) {
    it(`takes the name Ionic moved into the shadow root of ion-button (host label ${JSON.stringify(hostLabel)})`, async () => {
      const create = jasmine.createSpy('create').and.resolveTo({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve({ role: 'backdrop' }),
      });
      const host = document.createElement('div');
      if (hostLabel !== null) {
        host.setAttribute('aria-label', hostLabel);
      }
      const native = document.createElement('button');
      native.setAttribute('aria-label', 'Options for Alpha Filter');
      host.attachShadow({ mode: 'open' }).append(native);
      let picked: Promise<string | undefined>;
      host.addEventListener('click', (event) => {
        picked = ActionsPopoverComponent.pick(
          { create } as unknown as ModalController,
          {
            id: 'menu',
            items,
            breakpoints: [0, 1],
            initialBreakpoint: 1,
            openedBy: event,
          },
        );
      });

      host.click();
      await picked;

      expect(create.calls.mostRecent().args[0].htmlAttributes).toEqual({
        'aria-label': 'Options for Alpha Filter',
      });
    });
  }

  describe('the menu', () => {
    const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    const machineConnected = signal(true);

    function render() {
      TestBed.configureTestingModule({
        imports: [ActionsPopoverComponent],
        providers: [
          provideTranslateService(),
          { provide: ModalController, useValue: { dismiss } },
        ],
      });
      const fixture = TestBed.createComponent(ActionsPopoverComponent);
      fixture.componentRef.setInput('componentId', 'menu');
      fixture.componentRef.setInput('items', [
        popoverAction({
          role: 'POWER_ON',
          translationKey: 'POWER_ON',
          icon: 'power',
          visible: machineConnected,
        }),
        ...items,
        popoverAction({
          role: 'HIDDEN',
          translationKey: 'HIDDEN',
          icon: 'edit',
          visible: false,
        }),
      ]);
      fixture.detectChanges();
      return {
        fixture,
        menu: fixture.nativeElement as HTMLElement,
        entries: () => [
          ...(
            fixture.nativeElement as HTMLElement
          ).querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]'),
        ],
      };
    }

    beforeEach(() => machineConnected.set(true));

    it('is a menu of the visible entries, its icons hidden from screen readers', () => {
      const { menu, entries } = render();

      expect(entries().map((entry) => entry.textContent.trim())).toEqual([
        'POWER_ON',
        'EDIT',
        'DELETE',
      ]);
      for (const icon of menu.querySelectorAll('ion-icon')) {
        expect(icon.getAttribute('aria-hidden')).toBe('true');
      }
      expect(menu.querySelector('ion-header').getAttribute('aria-hidden')).toBe(
        'true',
      );
    });

    it('closes with the role of the chosen action', () => {
      const { entries } = render();

      entries()[2].click();

      expect(dismiss).toHaveBeenCalledWith(undefined, 'DELETE', 'menu');
    });

    it('keeps an entry in place when one before it hides with the menu open', () => {
      const { fixture, entries } = render();
      const del = entries()[2];

      machineConnected.set(false);
      fixture.detectChanges();

      expect(entries()[1]).toBe(del);
      expect(entries()[1].textContent.trim()).toBe('DELETE');
    });

    it('is one stop in the tab order and moves with the arrow keys', async () => {
      const { menu, entries } = render();
      // The entries only take focus once ion-content shows its content.
      await menu
        .querySelector<HTMLIonContentElement>('ion-content')
        .componentOnReady?.();
      const list = menu.querySelector<HTMLElement>('[role="menu"]');
      const press = (key: string) =>
        list.dispatchEvent(
          new KeyboardEvent('keydown', { key, bubbles: true }),
        );

      expect(entries().map((entry) => entry.tabIndex)).toEqual([0, -1, -1]);
      press('ArrowDown');
      expect(document.activeElement).toBe(entries()[0]);
      press('ArrowUp');
      expect(document.activeElement).toBe(entries()[2]);
      press('Home');
      expect(document.activeElement).toBe(entries()[0]);
      press('End');
      expect(document.activeElement).toBe(entries()[2]);
    });
  });
});
