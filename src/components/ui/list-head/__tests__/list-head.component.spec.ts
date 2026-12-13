import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { HeadSuggestion, ListHeadComponent } from '../list-head.component';

@Component({
  imports: [ListHeadComponent],
  template: `<app-list-head
    title="Mühlen"
    titleId="mill-title"
    searchName="Mühlen durchsuchen"
    [recent]="recent()"
    [query]="query()"
    [filterSay]="say()"
    [searchable]="searchable()"
    [filterCount]="filters()"
    (searched)="searches.push($event)"
    (typing)="typing.push($event)"
    (filter)="opened = opened + 1"
    (committed)="committed.push($event)"
    (recentCleared)="cleared = cleared + 1"
    [suggestions]="suggestions()"
    (suggested)="suggested.push($event)"
    (titleAway)="away.push($event)"
  >
    <button type="button" class="add">Mühle hinzufügen</button>
  </app-list-head>`,
})
class HostComponent {
  public readonly query = signal('');
  public readonly filters = signal(0);
  public readonly searchable = signal(true);
  public readonly say = signal(
    'Sortieren und filtern, sortiert nach zuletzt benutzt zuerst',
  );
  public readonly recent = signal<readonly string[]>(['kenia', 'natural']);
  public readonly searches: string[] = [];
  public readonly committed: string[] = [];
  public readonly suggestions = signal<readonly HeadSuggestion[]>([]);
  public readonly suggested: string[] = [];
  public cleared = 0;
  public readonly typing: boolean[] = [];
  public readonly away: boolean[] = [];
  public opened = 0;
}

describe('ListHeadComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function filterButton(): HTMLButtonElement {
    return element().querySelector('button.filter');
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function recentTerms(): string[] {
    return [...element().querySelectorAll('.recent .term')].map((term) =>
      term.textContent.trim(),
    );
  }

  /** What the field does when its width changes. */
  let resized: () => void;
  /** Whether the title is in view, as the test tells it. */
  let seen: (inView: boolean) => void;
  let watched: Element[];

  beforeEach(async () => {
    spyOn(window, 'ResizeObserver').and.callFake(
      class {
        public constructor(callback: () => void) {
          resized = callback;
        }
        public observe(): void {
          // Resizes come from the test.
        }
        public disconnect(): void {
          // Nothing to stop.
        }
      } as unknown as (callback: ResizeObserverCallback) => ResizeObserver,
    );
    watched = [];
    spyOn(window, 'IntersectionObserver').and.callFake(
      class {
        public constructor(callback: IntersectionObserverCallback) {
          seen = (inView) =>
            callback(
              [{ isIntersecting: inView } as IntersectionObserverEntry],
              this as unknown as IntersectionObserver,
            );
        }
        public observe(target: Element): void {
          watched.push(target);
        }
        public disconnect(): void {
          // Nothing to stop.
        }
      } as unknown as (
        callback: IntersectionObserverCallback,
      ) => IntersectionObserver,
    );
    TestBed.configureTestingModule({
      providers: [provideTranslateService()],
      imports: [HostComponent],
    });
    fixture = TestBed.createComponent(HostComponent);
    await settle();
  });

  it('reports when its title scrolls away and comes back, for the bar to name the page (V5 T3)', () => {
    expect(watched).toEqual([element().querySelector('h1')]);
    const away = fixture.componentInstance.away;
    seen(true);
    expect(away).toEqual([]);
    seen(false);
    seen(false);
    expect(away).toEqual([true]);
    seen(true);
    expect(away).toEqual([true, false]);
  });

  it('heads the list with its title, then the search, then what the page adds', () => {
    const title = element().querySelector('h1');
    expect(title.textContent.trim()).toBe('Mühlen');
    expect(title.id).toBe('mill-title');
    expect(title.getAttribute('tabindex')).toBe('-1');

    const parts = [...element().querySelector('app-list-head').children].map(
      (part) => part.tagName.toLowerCase() + '.' + part.classList[0],
    );
    expect(parts).toEqual(['h1.title', 'div.search-row', 'button.add']);

    const search = element().querySelector<
      HTMLElement & { placeholder: string }
    >('ion-searchbar');
    expect(search.getAttribute('role')).toBe('search');
    expect(search.placeholder).toBe('Mühlen durchsuchen');
  });

  it('has one button to sort and filter, named with the sorting', async () => {
    const buttons = element().querySelectorAll('.search-row > button');
    expect(buttons.length).toBe(1);
    expect(filterButton().getAttribute('aria-label')).toBe(
      'Sortieren und filtern, sortiert nach zuletzt benutzt zuerst',
    );
    expect(filterButton().getAttribute('aria-haspopup')).toBe('dialog');
    expect(filterButton().querySelector('.badge')).toBeNull();

    filterButton().click();
    expect(fixture.componentInstance.opened).toBe(1);

    fixture.componentInstance.filters.set(2);
    await settle();
    const badge = filterButton().querySelector('.badge');
    expect(badge.textContent.trim()).toBe('2');
    expect(badge.getAttribute('aria-hidden')).toBe('true');
  });

  it('has no button to sort and filter where the list has no sort', async () => {
    fixture.componentInstance.say.set('');
    await settle();
    expect(filterButton()).toBeNull();
    expect(element().querySelector('ion-searchbar')).not.toBeNull();
  });

  it('leaves the search and the button out without entries', async () => {
    fixture.componentInstance.searchable.set(false);
    await settle();
    expect(element().querySelector('.search-row')).toBeNull();
    expect(element().querySelector('h1')).not.toBeNull();
  });

  it('lines up with the list beside the gutters of a tablet', () => {
    expect(element().querySelector('app-list-head').classList).toContain(
      'list-head',
    );
  });

  it('says only the short word in the field where its name does not fit', async () => {
    const search = element().querySelector<
      HTMLElement & { placeholder: string }
    >('ion-searchbar');
    search.style.display = 'block';
    search.style.flex = 'none';
    // The app's font settings leave the shorthand "font" empty.
    const input = search.querySelector('input');
    input.style.fontSize = '16px';
    input.style.fontFeatureSettings = '"ss04"';

    search.style.width = '400px';
    resized();
    await settle();
    expect(search.placeholder).toBe('Mühlen durchsuchen');

    search.style.width = '120px';
    resized();
    await settle();
    expect(search.placeholder).toBe('LIST_HEAD_SEARCH_SHORT');
  });

  it('reports what is typed into the search', () => {
    const search = element().querySelector('ion-searchbar');
    search.dispatchEvent(
      new CustomEvent('ionInput', { detail: { value: 'nic' } }),
    );
    search.dispatchEvent(
      new CustomEvent('ionInput', { detail: { value: null } }),
    );
    expect(fixture.componentInstance.searches).toEqual(['nic', '']);
  });

  it('reports while the search is used, so the "+" can make room', async () => {
    const search = element().querySelector('ion-searchbar');
    const typing = fixture.componentInstance.typing;
    search.dispatchEvent(new CustomEvent('ionFocus'));
    window.dispatchEvent(new Event('keyboardWillShow'));
    await settle();
    search.dispatchEvent(new CustomEvent('ionBlur'));
    await settle();
    expect(typing).toEqual([true, false]);
  });

  it('gives the "+" back once the search is empty and the keyboard closed, though the field keeps the focus', async () => {
    const search = element().querySelector('ion-searchbar');
    const typing = fixture.componentInstance.typing;
    search.dispatchEvent(new CustomEvent('ionFocus'));
    await settle();
    // Focus alone, e.g. with a hardware keyboard, is no use yet.
    expect(typing).toEqual([]);

    fixture.componentInstance.query.set('nic');
    await settle();
    expect(typing).toEqual([true]);

    // Clear the search, then close the keyboard with Android back.
    window.dispatchEvent(new Event('keyboardWillShow'));
    fixture.componentInstance.query.set('');
    await settle();
    expect(typing).toEqual([true]);
    window.dispatchEvent(new Event('keyboardWillHide'));
    await settle();
    expect(typing).toEqual([true, false]);
  });

  describe('the terms searched last', () => {
    function search(): HTMLElement {
      return element().querySelector('ion-searchbar');
    }

    it('show while the field is focused and empty, newest first, as a group', async () => {
      expect(element().querySelector('.recent')).toBeNull();
      search().dispatchEvent(new CustomEvent('ionFocus'));
      await settle();
      const group = element().querySelector('.recent');
      expect(group.getAttribute('role')).toBe('group');
      expect(group.getAttribute('aria-label')).toBe('LIST_HEAD_RECENT');
      expect(recentTerms()).toEqual(['kenia', 'natural']);
      expect(group.querySelector('.clear').textContent.trim()).toBe(
        'LIST_HEAD_RECENT_CLEAR',
      );
      // Right below the search, before what the page adds.
      expect(group.previousElementSibling.classList).toContain('search-row');

      fixture.componentInstance.query.set('ke');
      await settle();
      expect(element().querySelector('.recent')).toBeNull();
    });

    it('stay while the focus moves on in the head and go once it leaves', async () => {
      search().dispatchEvent(new CustomEvent('ionFocus'));
      await settle();
      const head = element().querySelector('app-list-head');
      head.dispatchEvent(
        new FocusEvent('focusout', { relatedTarget: filterButton() }),
      );
      await settle();
      expect(recentTerms().length).toBe(2);

      head.dispatchEvent(
        new FocusEvent('focusout', { relatedTarget: document.body }),
      );
      await settle();
      expect(element().querySelector('.recent')).toBeNull();
    });

    it('search a term chosen and report it to keep; a tap keeps the focus in the field', async () => {
      search().dispatchEvent(new CustomEvent('ionFocus'));
      await settle();
      const natural =
        element().querySelectorAll<HTMLElement>('.recent .term')[1];
      const press = new PointerEvent('pointerdown', {
        bubbles: true,
        cancelable: true,
      });
      natural.dispatchEvent(press);
      expect(press.defaultPrevented).toBeTrue();

      natural.click();
      expect(fixture.componentInstance.searches).toEqual(['natural']);
      expect(fixture.componentInstance.committed).toEqual(['natural']);
    });

    it('report a search to keep once it is committed', () => {
      search().dispatchEvent(
        new CustomEvent('ionChange', { detail: { value: 'Huila' } }),
      );
      search().dispatchEvent(
        new CustomEvent('ionChange', { detail: { value: null } }),
      );
      expect(fixture.componentInstance.committed).toEqual(['Huila', '']);
    });

    it('offer to clear them, and show nothing without terms', async () => {
      search().dispatchEvent(new CustomEvent('ionFocus'));
      await settle();
      element().querySelector<HTMLElement>('.recent .clear').click();
      expect(fixture.componentInstance.cleared).toBe(1);

      fixture.componentInstance.recent.set([]);
      await settle();
      expect(element().querySelector('.recent')).toBeNull();
    });
  });

  describe('the suggestions', () => {
    const KIAMBU: HeadSuggestion = {
      key: '0',
      field: 'Bohnensorte',
      before: '',
      match: 'Kia',
      after: 'mbu AA',
      count: '121',
    };

    it('show below the field while it is used with text, the match in bold, and set a filter', async () => {
      fixture.componentInstance.suggestions.set([KIAMBU]);
      fixture.componentInstance.query.set('kia');
      await settle();
      expect(element().querySelector('.suggestions')).toBeNull();

      element()
        .querySelector('ion-searchbar')
        .dispatchEvent(new CustomEvent('ionFocus'));
      await settle();
      const group = element().querySelector('.suggestions');
      expect(group.getAttribute('aria-label')).toBe('LIST_HEAD_SUGGESTIONS');
      const row = group.querySelector<HTMLElement>('.suggestion');
      expect(row.querySelector('b').textContent).toBe('Kia');
      // Said in one piece, without a pause before a comma; shown apart.
      expect(row.querySelector('.visually-hidden').textContent.trim()).toBe(
        'Bohnensorte, Kiambu AA, 121',
      );
      expect(
        [...row.querySelectorAll('[aria-hidden="true"]')].map((part) =>
          part.textContent.replace(/\s+/g, ' ').trim(),
        ),
      ).toEqual(['', 'BohnensorteKiambu AA', '121']);
      // No recent terms beside them.
      expect(element().querySelector('.recent')).toBeNull();

      row.click();
      expect(fixture.componentInstance.suggested).toEqual(['0']);
    });
  });
});
