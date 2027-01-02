import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideIonicAngular } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { applyAndroidTextZoom } from '../../../../classes/angular/text-scale';
import { ReorderMove } from '../../../reorder-buttons/reorder-buttons.component';
import { ToggleListComponent, ToggleListRow } from '../toggle-list.component';

@Component({
  imports: [ToggleListComponent],
  template: `<app-toggle-list
    title="Cards"
    count="2 of 3 on the page"
    headId="cards-head"
    idPrefix="card-"
    switchLabel="ON_THE_PAGE"
    [sortable]="sortable()"
    [rows]="rows()"
    (switched)="switched.push($event)"
    (moved)="moved.push($event)"
    (opened)="opened.push($event)"
    ><p class="between">Search</p></app-toggle-list
  >`,
})
class HostComponent {
  public readonly sortable = signal(true);
  public readonly rows = signal<ToggleListRow[]>([
    { key: 'a', name: 'By country', say: 'By country', on: true },
    {
      key: 'b',
      name: 'By roaster',
      hint: 'preset',
      say: 'By roaster, preset',
      on: false,
    },
    { key: 'c', name: 'Bean', say: 'Bean', on: true, state: 'always' },
    {
      key: 'd',
      name: 'Water',
      hint: 'not for espresso',
      say: 'Water, not for espresso',
      on: false,
      state: '',
    },
  ]);
  public readonly switched: { key: string; on: boolean }[] = [];
  public readonly moved: ReorderMove[] = [];
  public readonly opened: string[] = [];
}

describe('ToggleListComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function items(): HTMLElement[] {
    return [...element().querySelectorAll<HTMLElement>('ion-item')];
  }

  afterEach(() => applyAndroidTextZoom(document, 100));

  beforeEach(async () => {
    TestBed.configureTestingModule({
      // Ionic draws a switch only once it knows its mode.
      providers: [provideIonicAngular(), provideTranslateService()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', { ON_THE_PAGE: '{{name}} on the page' });
    translate.use('en');
    fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
  });

  it('is one list named by its head with the count', () => {
    const head = element().querySelector('#cards-head');
    expect(head?.getAttribute('role')).toBe('heading');
    expect(head?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Cards 2 of 3 on the page',
    );
    const list = element().querySelector('ion-list');
    expect(list?.getAttribute('role')).toBe('list');
    expect(list?.getAttribute('aria-labelledby')).toBe('cards-head');
    expect(items().map((item) => item.id)).toEqual([
      'card-a',
      'card-b',
      'card-c',
      'card-d',
    ]);
  });

  it('shows what the page puts between its head and its rows', () => {
    const between = element().querySelector('.between');
    const follows = (first: Element, second: Element) =>
      !!(
        first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING
      );
    expect(follows(element().querySelector('#cards-head'), between)).toBeTrue();
    expect(follows(between, element().querySelector('ion-list'))).toBeTrue();
  });

  it('is no empty list without a row', async () => {
    fixture.componentInstance.rows.set([]);
    await fixture.whenStable();
    expect(element().querySelector('ion-list')).toBeNull();
    expect(element().querySelector('#cards-head')).not.toBeNull();
  });

  it('has no handle and cannot be dragged while it is not sortable', async () => {
    const group = () =>
      element().querySelector<HTMLIonReorderGroupElement>('ion-reorder-group');
    expect(group().disabled).toBeFalse();
    expect(element().querySelectorAll('ion-reorder').length).toBe(4);

    fixture.componentInstance.sortable.set(false);
    await fixture.whenStable();

    expect(group().disabled).toBeTrue();
    expect(element().querySelectorAll('ion-reorder').length).toBe(0);
    expect(element().querySelectorAll('ion-toggle').length).toBe(2);
    group().dispatchEvent(
      new CustomEvent('ionReorderEnd', {
        detail: { from: 2, to: 0, complete: () => undefined },
      }),
    );
    expect(fixture.componentInstance.moved).toEqual([]);
  });

  it('names each row and switch, and says a state instead of a switch', () => {
    const [a, b, c, d] = items();
    expect(b.querySelector('.hint')?.textContent?.trim()).toBe('preset');
    expect(b.querySelector('button.open')?.getAttribute('aria-label')).toBe(
      'By roaster, preset',
    );
    expect(a.querySelector('ion-toggle')?.getAttribute('aria-label')).toBe(
      'By country on the page',
    );
    expect(c.querySelector('ion-toggle')).toBeNull();
    expect(c.querySelector('.state')?.textContent?.trim()).toBe('always');
    // Its hint says it all: nothing at the place of the switch.
    expect(d.querySelector('ion-toggle')).toBeNull();
    expect(d.querySelector('.state')).toBeNull();
    expect(a.querySelector('ion-reorder')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
  });

  it('has the track of a switch on the middle of its target, level with the handle', async () => {
    const root = document.documentElement.style;
    root.setProperty('--bq-touch-target', '44px');
    const [a] = items();
    const toggle = a.querySelector('ion-toggle');
    await toggle.componentOnReady?.();
    const middle = (part: Element) => {
      const { top, height } = part.getBoundingClientRect();
      return top + height / 2;
    };
    const track = toggle.shadowRoot.querySelector('[part~=track]');
    expect(toggle.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    expect(Math.abs(middle(track) - middle(toggle))).toBeLessThan(1);
    root.removeProperty('--bq-touch-target');
  });

  it('keeps each handle a full target, also beside a name that wraps', async () => {
    const root = document.documentElement.style;
    root.setProperty('--bq-touch-target', '44px');
    element().style.width = '130px';
    await fixture.whenStable();
    const handles = [...element().querySelectorAll('ion-reorder')].map(
      (handle) => handle.getBoundingClientRect(),
    );
    for (const { width, height } of handles) {
      expect(width).toBeCloseTo(44, 0);
      expect(height).toBeCloseTo(44, 0);
    }
    expect(new Set(handles.map(({ left }) => Math.round(left))).size).toBe(1);
    root.removeProperty('--bq-touch-target');
  });

  it('puts switch and handle below the name at large text, a handle alone beside it', async () => {
    const root = document.documentElement.style;
    root.setProperty('--bq-touch-target', '44px');
    root.setProperty('--bq-space-6', '24px');
    element().style.width = '288px';
    const box = (row: HTMLElement, part: string) =>
      row.querySelector(part).getBoundingClientRect();
    const frames = async () => {
      for (let frame = 0; frame < 3; frame++) {
        await new Promise(requestAnimationFrame);
      }
      await fixture.whenStable();
    };
    await frames();
    const [a, , c, d] = items();
    expect(box(a, 'ion-toggle').left).toBeGreaterThanOrEqual(
      box(a, '.open').right,
    );

    applyAndroidTextZoom(document, 200);
    await frames();
    for (const [row, below] of [
      [a, 'ion-toggle'],
      [c, '.state'],
    ] as const) {
      const name = box(row, '.open');
      expect(name.width).toBeCloseTo(row.getBoundingClientRect().width, 0);
      expect(box(row, below).top).toBeGreaterThanOrEqual(name.bottom - 1);
      expect(box(row, 'ion-reorder').top).toBeGreaterThanOrEqual(
        name.bottom - 1,
      );
    }
    expect(box(d, 'ion-reorder').left).toBeGreaterThanOrEqual(
      box(d, '.open').right,
    );
    // The handle keeps its size and stays within the row.
    expect(box(a, 'ion-reorder ion-icon').width).toBeCloseTo(24, 0);
    root.removeProperty('--bq-touch-target');
    root.removeProperty('--bq-space-6');
  });

  it('wraps a long state at large text within the edges of the name', async () => {
    const root = document.documentElement.style;
    root.setProperty('--bq-section-pad', '12px');
    element().style.width = '200px';
    const host = fixture.componentInstance;
    host.sortable.set(false);
    host.rows.update((rows) =>
      rows.map((row) =>
        row.key === 'c'
          ? { ...row, state: 'right next to the long name' }
          : row,
      ),
    );
    applyAndroidTextZoom(document, 200);
    await fixture.whenStable();
    for (let frame = 0; frame < 3; frame++) {
      await new Promise(requestAnimationFrame);
    }

    const words = (selector: string) => {
      const range = document.createRange();
      range.selectNodeContents(items()[2].querySelector(selector));
      return range.getBoundingClientRect();
    };
    expect(words('.state').left).toBeGreaterThanOrEqual(
      words('.name').left - 0.5,
    );
    expect(words('.state').right).toBeLessThanOrEqual(
      items()[2].getBoundingClientRect().right - 11.5,
    );
    root.removeProperty('--bq-section-pad');
  });

  it('reports a switch, a tap on a row and a drop', () => {
    const [a, b] = items();
    b.querySelector('ion-toggle')?.dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: true } }),
    );
    a.querySelector<HTMLElement>('button.open')?.click();
    const complete = jasmine.createSpy('complete');
    element()
      .querySelector('ion-reorder-group')
      ?.dispatchEvent(
        new CustomEvent('ionReorderEnd', {
          detail: { from: 2, to: 0, complete },
        }),
      );

    const host = fixture.componentInstance;
    expect(host.switched).toEqual([{ key: 'b', on: true }]);
    expect(host.opened).toEqual(['a']);
    expect(host.moved).toEqual([{ from: 2, to: 0 }]);
    expect(complete).toHaveBeenCalled();
  });
});
