import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { ListHeadComponent } from '../list-head.component';
import { HeadSuggestion } from '../list-search.component';

@Component({
  imports: [ListHeadComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../theme/bq-tokens.scss',
  template: `<app-list-head
    searchName="Mühlen durchsuchen"
    [recent]="recent()"
    [query]="query()"
    [searchable]="searchable()"
    (searched)="searches.push($event)"
    (typing)="typing.push($event)"
    (committed)="committed.push($event)"
    (recentCleared)="cleared = cleared + 1"
    [suggestions]="suggestions()"
    [filterLabel]="filterLabel()"
    [filterCount]="2"
    (filterPressed)="filters = filters + 1"
    (entered)="entered = entered + 1"
    (suggested)="suggested.push($event)"
  >
    <button type="button" class="add">Mühle hinzufügen</button>
  </app-list-head>`,
})
class HostComponent {
  public readonly query = signal('');
  public readonly searchable = signal(true);
  public readonly recent = signal<readonly string[]>(['kenia', 'natural']);
  public readonly searches: string[] = [];
  public readonly committed: string[] = [];
  public readonly suggestions = signal<readonly HeadSuggestion[]>([]);
  public readonly suggested: string[] = [];
  public readonly filterLabel = signal('Sortieren und filtern, 2 Filter aktiv');
  public filters = 0;
  public entered = 0;
  public cleared = 0;
  public readonly typing: boolean[] = [];
}

describe('ListHeadComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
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
    TestBed.configureTestingModule({
      providers: [provideTranslateService()],
      imports: [HostComponent],
    });
    fixture = TestBed.createComponent(HostComponent);
    await settle();
  });

  it('keeps the list 14 off the head, with and without the search', async () => {
    const below = () =>
      getComputedStyle(element().querySelector('app-list-head')).marginBlockEnd;
    await settle();
    expect(below()).toBe('14px');

    fixture.componentInstance.searchable.set(false);
    await settle();
    expect(below()).toBe('14px');
  });

  it('has the search and at its end the button to sort and filter, then what the page adds', async () => {
    // The title is that of the bar (app-bar-title).
    expect(element().querySelector('h1')).toBeNull();
    const parts = [...element().querySelector('app-list-head').children].map(
      (part) => part.tagName.toLowerCase() + '.' + part.classList[0],
    );
    expect(parts).toEqual(['div.search-row', 'button.add']);

    const search = element().querySelector<
      HTMLElement & { placeholder: string }
    >('ion-searchbar');
    expect(search.getAttribute('role')).toBe('search');
    expect(search.placeholder).toBe('Mühlen durchsuchen');

    const filter = element().querySelector<HTMLElement>('ion-button.filter');
    // Ionic takes both over to the button in its shadow root.
    while (!filter.shadowRoot?.querySelector('button')) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    const button = filter.shadowRoot.querySelector('button');
    expect(button.getAttribute('aria-label')).toBe(
      'Sortieren und filtern, 2 Filter aktiv',
    );
    expect(button.getAttribute('aria-haspopup')).toBe('dialog');
    expect(element().querySelector('.badge').textContent).toBe('2');
    filter.click();
    expect(fixture.componentInstance.filters).toBe(1);
  });

  it('has no such button where the page names none', async () => {
    fixture.componentInstance.filterLabel.set('');
    await settle();
    expect(element().querySelector('ion-button')).toBeNull();
  });

  it('leaves the search out without entries', async () => {
    fixture.componentInstance.searchable.set(false);
    await settle();
    expect(element().querySelector('.search-row')).toBeNull();
    expect(element().querySelector('.add')).not.toBeNull();
  });

  it('says as the field gets the focus, so the page can prepare what it suggests', () => {
    element()
      .querySelector('ion-searchbar')
      .dispatchEvent(new CustomEvent('ionFocus'));
    expect(fixture.componentInstance.entered).toBe(1);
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
      expect(group.previousElementSibling.classList).toContain('entry');

      fixture.componentInstance.query.set('ke');
      await settle();
      expect(element().querySelector('.recent')).toBeNull();
    });

    it('stay while the focus moves on in the head and go once it leaves', async () => {
      search().dispatchEvent(new CustomEvent('ionFocus'));
      await settle();
      const head = element().querySelector('app-list-search');
      head.dispatchEvent(
        new FocusEvent('focusout', {
          relatedTarget: element().querySelector('.recent .clear'),
        }),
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
