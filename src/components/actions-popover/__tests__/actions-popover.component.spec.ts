import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController, PopoverController } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import {
  ActionsPopoverComponent,
  popoverAction,
  popoverDivider,
  popoverGroups,
  popoverHeader,
  popoverStatus,
} from '../actions-popover.component';

describe('ActionsPopoverComponent', () => {
  const items = [
    popoverHeader({ translationKey: 'HEADER' }),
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
  for (const role of ['backdrop', 'gesture', 'HEADER', undefined]) {
    it(`resolves no action for a menu closed with ${role}`, async () => {
      expect(await closedWith(role)).toBeUndefined();
    });
  }

  it('stands below its anchor, flush with its end, when one is given', async () => {
    const create = jasmine.createSpy('create').and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({ role: 'EDIT' }),
    });
    const sheet = jasmine.createSpy('sheet');
    const card = document.createElement('article');

    const picked = await ActionsPopoverComponent.pick(
      { create: sheet } as unknown as ModalController,
      {
        id: 'menu',
        items,
        breakpoints: [0, 1],
        initialBreakpoint: 1,
        anchor: {
          element: card,
          popovers: { create } as unknown as PopoverController,
          card: true,
        },
      },
    );

    expect(picked).toBe('EDIT');
    expect(sheet).not.toHaveBeenCalled();
    const options = create.calls.mostRecent().args[0];
    expect(options.event.target).toBe(card);
    expect(options).toEqual(
      jasmine.objectContaining({
        id: 'menu',
        side: 'bottom',
        alignment: 'end',
        cssClass: ['bq-menu', 'bq-menu-card'],
        componentProps: { componentId: 'menu', items, anchored: true },
      }),
    );
  });

  it('opens as a sheet from below while the text is large', () => {
    expect(ActionsPopoverComponent.asSheet(16)).toBeFalse();
    expect(ActionsPopoverComponent.asSheet(23)).toBeFalse();
    expect(ActionsPopoverComponent.asSheet(24)).toBeTrue();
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

  describe('popoverGroups', () => {
    it('groups the visible entries under their header and after a divider', () => {
      const groups = popoverGroups([
        popoverHeader({ translationKey: 'MACHINE' }),
        popoverAction({ role: 'ON', translationKey: 'ON', icon: 'on' }),
        popoverAction({
          role: 'OFF',
          translationKey: 'OFF',
          icon: 'off',
          visible: false,
        }),
        popoverDivider(),
        popoverAction({ role: 'EDIT', translationKey: 'EDIT', icon: 'edit' }),
        popoverAction({ role: 'COPY', translationKey: 'COPY', icon: 'copy' }),
      ]);

      expect(
        groups.map((group) => ({
          id: group.id,
          divided: group.divided,
          roles: group.actions.map((action) => action.role),
        })),
      ).toEqual([
        { id: 'header:MACHINE', divided: false, roles: ['ON'] },
        { id: 'action:EDIT', divided: true, roles: ['EDIT', 'COPY'] },
      ]);
    });

    it('leaves out a hidden header and a divider with nothing before it', () => {
      const groups = popoverGroups([
        popoverHeader({ translationKey: 'MACHINE', visible: false }),
        popoverDivider(),
        popoverAction({ role: 'EDIT', translationKey: 'EDIT', icon: 'edit' }),
      ]);

      expect(groups).toEqual([
        jasmine.objectContaining({
          id: 'action:EDIT',
          header: undefined,
          divided: false,
        }),
      ]);
    });

    // An empty group would leave an orphan header on screen and, as the first
    // group, take the menu's only tab stop with it.
    it('leaves out a header whose entries are all hidden', () => {
      const groups = popoverGroups([
        popoverHeader({ translationKey: 'MACHINE' }),
        popoverAction({
          role: 'ON',
          translationKey: 'ON',
          icon: 'on',
          visible: false,
        }),
        popoverHeader({ translationKey: 'BEAN' }),
        popoverAction({ role: 'EDIT', translationKey: 'EDIT', icon: 'edit' }),
      ]);

      expect(groups.map((group) => group.id)).toEqual(['header:BEAN']);
    });

    it('keeps a divider before the next group when the group after it is empty', () => {
      const groups = popoverGroups([
        popoverAction({ role: 'COPY', translationKey: 'COPY', icon: 'copy' }),
        popoverDivider(),
        popoverHeader({ translationKey: 'MACHINE' }),
        popoverHeader({ translationKey: 'BEAN' }),
        popoverAction({ role: 'EDIT', translationKey: 'EDIT', icon: 'edit' }),
      ]);

      expect(
        groups.map((group) => ({ id: group.id, divided: group.divided })),
      ).toEqual([
        { id: 'action:COPY', divided: false },
        { id: 'header:BEAN', divided: true },
      ]);
    });
  });

  describe('the menu', () => {
    const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    const machineConnected = signal(true);

    function render() {
      TestBed.configureTestingModule({
        imports: [ActionsPopoverComponent, TranslateModule.forRoot()],
        providers: [
          { provide: ModalController, useValue: { dismiss } },
          { provide: PopoverController, useValue: {} },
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
        popoverDivider(),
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

    it('names the group of entries after its header', () => {
      const { menu } = render();

      const group = menu.querySelector('[role="group"][aria-labelledby]');
      const header = menu.querySelector(
        `#${CSS.escape(group.getAttribute('aria-labelledby'))}`,
      );
      expect(header.textContent.trim()).toBe('HEADER');
      expect(group.querySelectorAll('[role="menuitem"]').length).toBe(2);
    });

    it('tells a state in a line that cannot be chosen and reads out its change', () => {
      TestBed.configureTestingModule({
        imports: [ActionsPopoverComponent, TranslateModule.forRoot()],
        providers: [
          { provide: ModalController, useValue: { dismiss } },
          { provide: PopoverController, useValue: {} },
        ],
      });
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('en', {
        CHECKING: 'Checking',
        OFFLINE: 'Offline',
      });
      translate.use('en');
      const fixture = TestBed.createComponent(ActionsPopoverComponent);
      const state = signal('CHECKING');
      const answered = signal(false);
      fixture.componentRef.setInput('componentId', 'menu');
      fixture.componentRef.setInput('items', [
        popoverHeader({ translationKey: 'MACHINE' }),
        popoverStatus({
          translationKey: state,
          visible: computed(() => !answered()),
        }),
        popoverAction({
          role: 'ON',
          translationKey: 'ON',
          icon: 'power',
          visible: answered,
        }),
      ]);
      fixture.detectChanges();
      const menu = fixture.nativeElement as HTMLElement;
      const status = menu.querySelector('[role="status"]');

      expect(status?.textContent?.trim()).toBe('Checking');
      expect(status?.closest('[role="menuitem"]')).toBeNull();
      expect(status?.closest('[role="group"]')).not.toBeNull();
      expect(menu.querySelector('h4')?.textContent?.trim()).toBe('MACHINE');

      state.set('OFFLINE');
      fixture.detectChanges();
      expect(menu.querySelector('[role="status"]')).toBe(status);
      expect(status?.textContent?.trim()).toBe('Offline');

      answered.set(true);
      fixture.detectChanges();
      expect(menu.querySelector('[role="status"]')).toBeNull();
      expect(menu.querySelectorAll('[role="menuitem"]').length).toBe(1);
    });

    it('closes a menu at its anchor with the role of the chosen action, without grip and close button', () => {
      const popoverDismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
      TestBed.configureTestingModule({
        imports: [ActionsPopoverComponent, TranslateModule.forRoot()],
        providers: [
          { provide: ModalController, useValue: { dismiss } },
          { provide: PopoverController, useValue: { dismiss: popoverDismiss } },
        ],
      });
      const fixture = TestBed.createComponent(ActionsPopoverComponent);
      fixture.componentRef.setInput('componentId', 'menu');
      fixture.componentRef.setInput('items', [
        ...items,
        popoverAction({
          role: 'GONE',
          translationKey: 'GONE',
          icon: 'delete',
          danger: true,
        }),
      ]);
      fixture.componentRef.setInput('anchored', true);
      fixture.detectChanges();
      const menu = fixture.nativeElement as HTMLElement;

      expect(menu.querySelector('ion-header')).toBeNull();
      expect(menu.querySelector('app-sheet-close-button')).toBeNull();
      const entries = menu.querySelectorAll<HTMLElement>('[role="menuitem"]');
      expect(entries[2].classList).toContain('danger');
      entries[1].click();

      expect(popoverDismiss).toHaveBeenCalledWith(undefined, 'DELETE', 'menu');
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
