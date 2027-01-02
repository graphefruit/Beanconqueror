import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import {
  ActionSheetComponent,
  SHEET_BACK,
  SheetGroup,
  sheetGroupsOf,
} from '../action-sheet.component';

const GROUPS: SheetGroup[] = [
  {
    actions: [
      { role: 'DETAIL', translationKey: 'DETAIL', icon: 'list-outline' },
      { role: 'EDIT', translationKey: 'EDIT', icon: 'create-outline' },
    ],
  },
  {
    status: 'MACHINE_CHECKING',
    actions: [
      {
        role: 'SHOW_BREWS',
        translationKey: 'POPOVER_SHOW_BREWS',
        icon: 'reorder-three-outline',
        count: '1.312',
      },
    ],
  },
  {
    actions: [
      { role: 'ARCHIVE', translationKey: 'ARCHIVE', icon: 'archive-outline' },
      {
        role: 'DELETE',
        translationKey: 'DELETE',
        icon: 'trash-outline',
        danger: true,
      },
    ],
  },
];

describe('ActionSheetComponent', () => {
  let fixture: ComponentFixture<ActionSheetComponent>;
  let element: HTMLElement;
  const groups = signal<readonly SheetGroup[]>(GROUPS);

  it('has a line below its head only while entries lie above', async () => {
    element.style.cssText = 'position: fixed; inset: 0; max-height: 160px';
    document.body.append(element);
    try {
      const menu = element.querySelector('.menu');
      expect(menu.scrollHeight).toBeGreaterThan(menu.clientHeight + 40);
      const isLined = async (wanted: boolean) => {
        const edge = element.querySelector('app-sheet-edge span');
        for (
          let i = 0;
          i < 60 && edge?.classList.contains('more') !== wanted;
          i++
        ) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
          await fixture.whenStable();
        }
        return edge?.classList.contains('more');
      };
      expect(await isLined(false)).toBeFalse();
      menu.scrollTop = 40;
      expect(await isLined(true)).toBeTrue();
      menu.scrollTop = 0;
      expect(await isLined(false)).toBeFalse();
    } finally {
      element.remove();
    }
  });

  it('breaks a word of its second line that is too long for it, with a hyphen', async () => {
    element.style.cssText =
      'position: fixed; inset: 0 auto auto 0; width: 320px';
    document.body.append(element);
    try {
      fixture.componentRef.setInput('subtitle', [
        'Spezialitätenkaffeerösterei'.repeat(2),
        '238 g',
      ]);
      fixture.detectChanges();
      await fixture.whenStable();
      const line = element.querySelector('.subtitle').getBoundingClientRect();
      const [name] = element.querySelectorAll<HTMLElement>('.part');
      expect(name.getBoundingClientRect().right).toBeLessThanOrEqual(
        line.right,
      );
      expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
      expect(getComputedStyle(name).hyphens).toBe('auto');
    } finally {
      element.remove();
    }
  });

  function entries(): HTMLButtonElement[] {
    return [
      ...element.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
    ];
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      DETAIL: 'Details',
      EDIT: 'Bearbeiten',
      POPOVER_SHOW_BREWS: 'Zugehörige Brühungen',
      ARCHIVE: 'Archivieren',
      DELETE: 'Löschen',
      CLOSE: 'Schließen',
      BACK: 'Zurück',
      MACHINE_CHECKING: 'Maschine wird gefragt …',
      MACHINE_ON: 'Maschine ist an',
    });
    translate.use('de');
    groups.set(GROUPS);
    fixture = TestBed.createComponent(ActionSheetComponent);
    fixture.componentRef.setInput('title', 'Comandante C40');
    fixture.componentRef.setInput('groups', groups);
    fixture.detectChanges();
    await fixture.whenStable();
    element = fixture.nativeElement as HTMLElement;
  });

  it('heads the sheet with the name of the entry and a named close button', () => {
    const heading = element.querySelector('h1');
    expect(heading.textContent.trim()).toBe('Comandante C40');
    expect(heading.getAttribute('tabindex')).toBe('-1');
    const close = element.querySelector('.close');
    expect(close.getAttribute('aria-label')).toBe('Schließen');
    expect(close.querySelector('ion-icon').getAttribute('aria-hidden')).toBe(
      'true',
    );
  });

  it('shows no line below the title unless it is given', async () => {
    expect(element.querySelector('.subtitle')).toBeNull();

    fixture.componentRef.setInput('subtitle', ['238 g', '312 Brühungen']);
    fixture.componentRef.setInput('subtitleSaid', '238 Gramm, 312 Brühungen');
    fixture.detectChanges();
    await fixture.whenStable();

    // In the head, right below the title.
    const line = element.querySelector('app-sheet-head h1 + .subtitle');
    expect(
      [...line.querySelectorAll('[aria-hidden="true"] .part')].map(
        (part) => part.textContent,
      ),
    ).toEqual(['238 g', '312 Brühungen']);
    expect(line.querySelector('.visually-hidden').textContent).toBe(
      '238 Gramm, 312 Brühungen',
    );
  });

  it('shows the entries in their groups, deleting last as a danger', () => {
    const menu = element.querySelector('[role="menu"]');
    expect(menu.getAttribute('aria-label')).toBe('Comandante C40');
    // The name of an entry: a pause between word and count, said only.
    const shown = [...element.querySelectorAll('[role="group"]')].map((group) =>
      [...group.querySelectorAll('[role="menuitem"]')].map(
        (entry) =>
          entry.getAttribute('aria-label') ??
          entry.textContent.replace(/\s+/g, ' ').trim(),
      ),
    );
    expect(shown).toEqual([
      ['Details', 'Bearbeiten'],
      ['Zugehörige Brühungen, 1.312'],
      ['Archivieren', 'Löschen'],
    ]);
    expect(
      entries().map((entry) => entry.classList.contains('danger')),
    ).toEqual([false, false, false, false, true]);
    // One stop for the keyboard: the arrows move between the entries.
    expect(entries().map((entry) => entry.tabIndex)).toEqual([
      0, -1, -1, -1, -1,
    ]);
  });

  it('tells the state of a group and follows its change', async () => {
    const status = element.querySelector('[role="status"]');
    expect(status.textContent.trim()).toBe('Maschine wird gefragt …');
    // A menu holds only its entries; the group points to its state.
    expect(status.closest('[role="menu"]')).toBeNull();
    expect(
      element
        .querySelectorAll('[role="group"]')[1]
        .getAttribute('aria-describedby'),
    ).toBe(status.id);

    groups.set([GROUPS[0], { ...GROUPS[1], status: 'MACHINE_ON' }, GROUPS[2]]);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(element.querySelector('[role="status"]').textContent.trim()).toBe(
      'Maschine ist an',
    );
  });

  it('moves between the entries with the arrow keys, Home and End', () => {
    const menu = element.querySelector<HTMLElement>('[role="menu"]');
    const press = (key: string) =>
      menu.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
      );
    entries()[0].focus();
    press('ArrowDown');
    expect(document.activeElement).toBe(entries()[1]);
    press('End');
    expect(document.activeElement).toBe(entries()[4]);
    press('ArrowDown');
    expect(document.activeElement).toBe(entries()[0]);
    press('ArrowUp');
    expect(document.activeElement).toBe(entries()[4]);
    press('Home');
    expect(document.activeElement).toBe(entries()[0]);
  });

  it('closes with the role of the entry chosen, or without one', async () => {
    const modal = document.createElement('ion-modal');
    const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    (modal as unknown as { dismiss: typeof dismiss }).dismiss = dismiss;
    modal.appendChild(element);

    entries()[4].click();
    await fixture.whenStable();
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'DELETE');

    element.querySelector<HTMLElement>('.close').click();
    await fixture.whenStable();
    expect(dismiss).toHaveBeenCalledWith(undefined, 'cancel');
  });

  it('offers "Back" before the title only on a level of another sheet, which it closes as such', async () => {
    const named = (name: string) =>
      [...element.querySelectorAll('app-sheet-head button')].filter(
        (button) => button.getAttribute('aria-label') === name,
      );
    expect(named('Zurück')).toEqual([]);

    fixture.componentRef.setInput('back', true);
    fixture.detectChanges();
    const modal = document.createElement('ion-modal');
    const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    (modal as unknown as { dismiss: typeof dismiss }).dismiss = dismiss;
    modal.appendChild(element);

    const [back] = named('Zurück');
    expect(back.nextElementSibling.querySelector('h1')).not.toBeNull();
    (back as HTMLElement).click();
    await fixture.whenStable();
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, SHEET_BACK);
  });
});

describe('ActionSheetComponent.pick', () => {
  function fakeModal(role: string) {
    const element = document.createElement('div');
    const heading = document.createElement('h1');
    heading.tabIndex = -1;
    element.appendChild(heading);
    document.body.appendChild(element);
    // Ionic gives the role of the dialog to a wrapper in its shadow root.
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.appendChild(document.createElement('slot'));
    element.attachShadow({ mode: 'open' }).appendChild(dialog);
    return {
      element,
      heading,
      dialog,
      shadowRoot: element.shadowRoot,
      present: jasmine.createSpy('present').and.resolveTo(),
      onWillDismiss: jasmine.createSpy('onWillDismiss').and.resolveTo({ role }),
      querySelector: (selector: string) => element.querySelector(selector),
    };
  }

  afterEach(() => {
    document.body
      .querySelectorAll(':scope > div:has(> h1)')
      .forEach((one) => one.remove());
  });

  it('opens a sheet from below on a phone and puts the focus on its title', async () => {
    const modal = fakeModal('EDIT');
    const modals = jasmine.createSpyObj<ModalController>('ModalController', {
      create: Promise.resolve(modal as unknown as HTMLIonModalElement),
    });
    modal.present.and.callFake(() => {
      expect(document.activeElement).not.toBe(modal.heading);
      return Promise.resolve();
    });

    const role = await ActionSheetComponent.pick(modals, {
      id: 'mill-actions',
      title: 'Niche Zero',
      groups: signal(GROUPS),
      tablet: false,
    });

    expect(role).toBe('EDIT');
    expect(document.activeElement).toBe(modal.heading);
    const options = modals.create.calls.mostRecent().args[0];
    expect(options.id).toBe('mill-actions');
    expect(options.cssClass).toEqual(['bq-sheet', 'bq-action-sheet']);
    expect(options.breakpoints).toEqual([0, 1]);
    expect(options.initialBreakpoint).toBe(1);
    expect(options.htmlAttributes).toEqual({ 'aria-label': 'Niche Zero' });
    expect(modal.dialog.hasAttribute('aria-description')).toBeFalse();
    expect(options.componentProps).toEqual({
      title: 'Niche Zero',
      groups: jasmine.anything(),
    });
  });

  it('tells "Back" only from a sheet that offers it', async () => {
    const pick = async (back: boolean) => {
      const modals = jasmine.createSpyObj<ModalController>('ModalController', {
        create: Promise.resolve(
          fakeModal(SHEET_BACK) as unknown as HTMLIonModalElement,
        ),
      });
      const role = await ActionSheetComponent.pick(modals, {
        id: 'bean-share',
        title: 'Teilen',
        groups: signal(GROUPS),
        tablet: false,
        back,
      });
      return [role, modals.create.calls.mostRecent().args[0].componentProps];
    };

    expect(await pick(true)).toEqual([
      SHEET_BACK,
      jasmine.objectContaining({ back: true }),
    ]);
    expect((await pick(false))[0]).toBeUndefined();
  });

  it('names the dialog by its title and describes it by the line below', async () => {
    const modal = fakeModal('EDIT');
    const modals = jasmine.createSpyObj<ModalController>('ModalController', {
      create: Promise.resolve(modal as unknown as HTMLIonModalElement),
    });

    await ActionSheetComponent.pick(modals, {
      id: 'vessel-actions',
      title: 'Hario-Kanne',
      subtitle: ['238 g', '312 Brühungen'],
      subtitleSaid: '238 Gramm, 312 Brühungen',
      groups: signal(GROUPS),
      tablet: false,
    });

    const options = modals.create.calls.mostRecent().args[0];
    expect(options.htmlAttributes).toEqual({ 'aria-label': 'Hario-Kanne' });
    expect(modal.dialog.getAttribute('aria-description')).toBe(
      '238 Gramm, 312 Brühungen',
    );
    expect(options.componentProps).toEqual({
      title: 'Hario-Kanne',
      groups: jasmine.anything(),
      subtitle: ['238 g', '312 Brühungen'],
      subtitleSaid: '238 Gramm, 312 Brühungen',
    });
  });

  it('is a dialog in the middle on a tablet', async () => {
    const modal = fakeModal('backdrop');
    const modals = jasmine.createSpyObj<ModalController>('ModalController', {
      create: Promise.resolve(modal as unknown as HTMLIonModalElement),
    });

    const role = await ActionSheetComponent.pick(modals, {
      id: 'mill-actions',
      title: 'Niche Zero',
      groups: signal(GROUPS),
      tablet: true,
    });

    // Closed beside the sheet: no entry was chosen.
    expect(role).toBeUndefined();
    const options = modals.create.calls.mostRecent().args[0];
    expect(options.breakpoints).toBeUndefined();
    expect(options.initialBreakpoint).toBeUndefined();
  });
});

describe('sheetGroupsOf', () => {
  it('makes groups of entries with their counts written out, empty ones left out', () => {
    expect(
      sheetGroupsOf(
        [
          [{ role: 'EDIT', translationKey: 'EDIT', icon: 'create-outline' }],
          [],
          [
            {
              role: 'SHOW_BREWS',
              translationKey: 'POPOVER_SHOW_BREWS',
              icon: 'reorder-three-outline',
              count: 1312,
            },
          ],
        ],
        (count) => `#${count}`,
      ),
    ).toEqual([
      {
        actions: [
          { role: 'EDIT', translationKey: 'EDIT', icon: 'create-outline' },
        ],
      },
      {
        actions: [
          {
            role: 'SHOW_BREWS',
            translationKey: 'POPOVER_SHOW_BREWS',
            icon: 'reorder-three-outline',
            count: '#1312',
          },
        ],
      },
    ]);
  });
});
