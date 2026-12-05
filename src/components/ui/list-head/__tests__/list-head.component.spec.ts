import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TranslateModule } from '@ngx-translate/core';

import { ListHeadComponent } from '../list-head.component';

@Component({
  imports: [ListHeadComponent],
  template: `<app-list-head
    title="Mühlen"
    titleId="mill-title"
    searchName="Mühlen durchsuchen"
    [query]="query()"
    [filterSay]="say()"
    [searchable]="searchable()"
    [filterCount]="filters()"
    (searched)="searches.push($event)"
    (filter)="opened = opened + 1"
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
  public readonly searches: string[] = [];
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

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent, TranslateModule.forRoot()],
    });
    fixture = TestBed.createComponent(HostComponent);
    await settle();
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
});
