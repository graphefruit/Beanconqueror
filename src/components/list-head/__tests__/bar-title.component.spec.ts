import { Component, CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { IonContent } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { UILog } from '../../../services/uiLog';
import { hardwareBack } from '../../../test-utils/hardware-back';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../virtual-list/virtual-list.component';
import { BarTitleComponent } from '../bar-title.component';
import { HEAD_FILTER } from '../head-filter';
import { ListHeadComponent } from '../list-head.component';
import { ListSearchComponent } from '../list-search.component';

/** An earlier page Ionic keeps in the DOM, with the same list, then the page shown. */
@Component({
  imports: [
    BarTitleComponent,
    ListHeadComponent,
    VirtualListComponent,
    VirtualRowDirective,
  ],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    @for (page of ['earlier', 'page']; track page) {
      <section [class]="page">
        <ion-header>
          <app-bar-title
            title="Brühungen"
            titleId="brew-title"
            [centred]="centred()"
          />
        </ion-header>
        <ion-content>
          <app-list-head
            searchName="Brühungen durchsuchen"
            [searchable]="searchable()"
            [query]="page === 'page' ? query() : ''"
            [filterLabel]="filterLabel()"
            [filterCount]="1"
            (searched)="search($event)"
            (typing)="typing.push($event)"
            (filterPressed)="filters = filters + 1"
          />
          <app-virtual-list [items]="items" [itemKey]="key" [estimateSize]="50">
            <ng-template [appVirtualRow]="items" let-item>
              <p>{{ item }}</p>
            </ng-template>
          </app-virtual-list>
        </ion-content>
      </section>
    }
  `,
  providers: [
    {
      provide: IonContent,
      useValue: {
        getScrollElement: () => Promise.resolve(document.createElement('div')),
      },
    },
  ],
})
class HostComponent {
  public readonly searchable = signal(true);
  public readonly centred = signal(false);
  public readonly query = signal('');
  public readonly filterLabel = signal('Sort and filter');
  public readonly items = ['a', 'b'];
  public readonly key = (item: string) => item;
  public readonly searches: string[] = [];
  public readonly typing: boolean[] = [];
  public filters = 0;

  public search(query: string): void {
    this.searches.push(query);
    this.query.set(query);
  }
}

describe('BarTitleComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  /** What the observer of an element reports, as the test tells it. */
  let watched: Map<Element, (...inView: boolean[]) => void>;
  let stopped: number;
  let back: ReturnType<typeof hardwareBack>;

  function page(): HTMLElement {
    return (fixture.nativeElement as HTMLElement).querySelector('.page');
  }

  function find<E extends HTMLElement = HTMLElement>(selector: string): E {
    return page().querySelector<E>(selector);
  }

  function inBar<E extends HTMLElement = HTMLElement>(selector: string): E {
    return find<E>(`app-bar-title ${selector}`);
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    // Ionic draws its parts some frames later.
    while (page().querySelector('ion-button:not(.hydrated)')) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  }

  async function roll(...away: boolean[]): Promise<void> {
    watched.get(find('app-list-head'))(...away.map((one) => !one));
    await settle();
  }

  /** Ionic takes the name of a button over to the one in its shadow root. */
  function nameOf(button: HTMLElement): string | null {
    return (
      button.getAttribute('aria-label') ??
      button.shadowRoot?.querySelector('button')?.getAttribute('aria-label') ??
      null
    );
  }

  /** The buttons to sort and filter that can be reached. */
  function filterButtons(): HTMLElement[] {
    return [...page().querySelectorAll<HTMLElement>('ion-button')].filter(
      (button) =>
        nameOf(button) === 'Sort and filter' &&
        getComputedStyle(button).visibility === 'visible',
    );
  }

  beforeEach(async () => {
    watched = new Map();
    stopped = 0;
    spyOn(window, 'IntersectionObserver').and.callFake(
      class {
        public constructor(
          private readonly callback: IntersectionObserverCallback,
        ) {}
        public observe(target: Element): void {
          watched.set(target, (...inView) =>
            this.callback(
              inView.map(
                (one) => ({ isIntersecting: one }) as IntersectionObserverEntry,
              ),
              this as unknown as IntersectionObserver,
            ),
          );
        }
        public disconnect(): void {
          stopped += 1;
        }
      } as unknown as (
        callback: IntersectionObserverCallback,
      ) => IntersectionObserver,
    );
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: UILog, useValue: jasmine.createSpyObj('UILog', ['error']) },
      ],
    });
    back = hardwareBack();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.append(fixture.nativeElement as HTMLElement);
    await settle();
  });

  afterEach(() => (fixture.nativeElement as HTMLElement).remove());

  it('shows the title as the one heading of the page, at the top and rolled', async () => {
    for (const rolled of [false, true]) {
      await roll(rolled);
      const titles = page().querySelectorAll('h1');
      expect(titles.length).toBe(1);
      expect(titles[0].textContent.trim()).toBe('Brühungen');
      expect([titles[0].id, titles[0].tabIndex]).toEqual(['brew-title', -1]);
    }
  });

  it('leads to the top from the title once the search has rolled away, and puts the focus on it', async () => {
    expect(inBar('.to-top')).toBeNull();
    await roll(true);
    const listTop = spyOn(VirtualListComponent.prototype, 'scrollToTop');
    // One name: a hidden part beside the text was read "Brühungen . …".
    expect(inBar('.to-top').getAttribute('aria-label')).toBe(
      'Brühungen. LIST_HEAD_TO_TOP',
    );
    inBar('.to-top').click();
    expect(listTop).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(find('h1'));

    await roll(false);
    expect(inBar('.to-top')).toBeNull();
  });

  it('listens to the list of its own page, not to that of an earlier one', async () => {
    const earlier = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLElement>('.earlier app-list-head');
    watched.get(earlier)(false);
    await settle();
    expect(inBar('.to-top')).toBeNull();
  });

  it('follows the last of several changes reported at once', async () => {
    await roll(true, false);
    expect(inBar('.to-top')).toBeNull();
    await roll(false, true);
    expect(inBar('.to-top')).not.toBeNull();
  });

  it('stays as it was while its page is not shown, as in another tab', async () => {
    page().style.display = 'none';
    await roll(true);
    expect(inBar('.to-top')).toBeNull();

    page().style.display = '';
    await roll(true);
    expect(inBar('.to-top')).not.toBeNull();
  });

  it('has one button to sort and filter at a time, in the row and in the bar', async () => {
    expect(filterButtons().length).toBe(1);
    expect(find('app-list-head').contains(filterButtons()[0])).toBeTrue();

    await roll(true);
    expect(filterButtons().length).toBe(1);
    expect(find('app-bar-title').contains(filterButtons()[0])).toBeTrue();
    // The page finds the one that is there by its class.
    expect([...page().querySelectorAll('ion-button.filter')]).toEqual(
      filterButtons(),
    );
    filterButtons()[0].click();
    expect(host.filters).toBe(1);
  });

  it('hands the focus from one button to sort and filter to the other', async () => {
    const focused = spyOn(HTMLElement.prototype, 'focus').and.callThrough();
    const filter = filterButtons()[0];
    filter.tabIndex = 0;
    filter.focus();
    expect(document.activeElement).toBe(filter);
    focused.calls.reset();

    await roll(true);
    expect(focused.calls.first().object).toBe(filterButtons()[0]);
  });

  it('has the button to sort and filter in the bar where there is nothing to search', async () => {
    host.searchable.set(false);
    await settle();
    expect(filterButtons().length).toBe(1);
    expect(find('app-bar-title').contains(filterButtons()[0])).toBeTrue();
    expect(inBar('ion-button.search')).toBeNull();
  });

  it('opens the search in the bar, bound to that of the list, and closes it empty', async () => {
    await roll(true);
    const row = find<HTMLElement>('.search-row');
    expect(row.hidden).toBeFalse();
    const anchor = { key: 'b', offset: 3 };
    spyOn(VirtualListComponent.prototype, 'anchor').and.returnValue(
      anchor as unknown as ReturnType<VirtualListComponent<string>['anchor']>,
    );
    const restore = spyOn(VirtualListComponent.prototype, 'restore');
    const top = spyOn(VirtualListComponent.prototype, 'scrollToTop');

    expect(nameOf(inBar('ion-button.search'))).toBe('Brühungen durchsuchen');
    inBar('ion-button.search').click();
    await settle();
    expect(row.hidden).toBeTrue();
    expect(filterButtons().length).toBe(0);
    // One button empties and closes it, not a second one of Ionic's over it.
    expect(
      inBar<HTMLElement & { showClearButton: string }>('ion-searchbar')
        .showClearButton,
    ).toBe('never');
    // The page keeps its heading below the field.
    expect(find('h1')).not.toBeNull();

    inBar('ion-searchbar').dispatchEvent(
      new CustomEvent('ionInput', { detail: { value: 'ke' } }),
    );
    await settle();
    expect(host.searches).toEqual(['ke']);
    // What it finds is read from its start.
    expect(top).toHaveBeenCalledTimes(1);

    inBar('.close').click();
    await settle();
    expect(host.searches).toEqual(['ke', '']);
    expect(host.typing.at(-1)).toBeFalse();
    expect(inBar('ion-searchbar')).toBeNull();
    expect(row.hidden).toBeFalse();
    expect(restore).toHaveBeenCalledOnceWith(anchor as never);
  });

  it('has something the page can put the focus on where its filters are gone', async () => {
    const target = () => page().querySelector<HTMLElement>(HEAD_FILTER);
    expect(target()).toBe(filterButtons()[0]);
    await roll(true);
    expect(target()).toBe(filterButtons()[0]);

    inBar('ion-button.search').click();
    await settle();
    expect(target()).toBe(inBar('.close'));
    target().focus();
    expect(document.activeElement).toBe(inBar('.close'));

    // Its few hits bring the list back to the top; the bar keeps the search.
    await roll(false);
    expect(target()).toBe(inBar('.close'));
  });

  it('keeps what follows as far below the head while the bar holds the search', async () => {
    const list = find('app-list-head');
    list.style.setProperty('--bq-space-3', '12px');
    list.style.setProperty('--bq-space-1', '4px');
    expect(getComputedStyle(list).marginBottom).toBe('14px');
    await roll(true);
    inBar('ion-button.search').click();
    await settle();
    expect(find<HTMLElement>('.search-row').offsetHeight).toBe(0);
    expect(getComputedStyle(list).marginBottom).toBe('14px');
  });

  it('closes the open search with Android back, which leaves the page alone meanwhile', async () => {
    expect(back.press()).toBe('passed on');
    await roll(true);
    inBar('ion-button.search').click();
    await settle();

    // A page of another tab keeps its search, and back is that of the tab shown.
    page().style.display = 'none';
    expect(back.press()).toBe('passed on');
    page().style.display = '';

    expect(back.press()).toBe('taken');
    await settle();
    expect(inBar('ion-searchbar')).toBeNull();
    expect(find<HTMLElement>('.search-row').hidden).toBeFalse();
    expect(back.press()).toBe('passed on');
  });

  it('closes the open search with Escape, and does not search again for nothing', async () => {
    await roll(true);
    inBar('ion-button.search').click();
    await settle();
    // Ionic closes the dialog around the list by the key on the document.
    const onDocument = jasmine.createSpy('keydown');
    document.addEventListener('keydown', onDocument);
    inBar('ion-searchbar').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    document.removeEventListener('keydown', onDocument);
    await settle();
    expect(inBar('ion-searchbar')).toBeNull();
    expect(host.searches).toEqual([]);
    expect(onDocument).not.toHaveBeenCalled();
  });

  it('puts the focus into the field that holds the search, in the row or in the bar', async () => {
    const list = fixture.debugElement
      .queryAll(By.directive(ListHeadComponent))
      .at(-1).componentInstance as ListHeadComponent;
    const focused = spyOn(ListSearchComponent.prototype, 'focus');
    const inWhich = () => focused.calls.mostRecent().object as unknown;
    const fields = () =>
      fixture.debugElement
        .queryAll(By.directive(ListSearchComponent))
        .map((one) => one.componentInstance as ListSearchComponent);
    const bar = () => fields().find((one) => one.inBar());

    await roll(true);
    inBar('ion-button.search').click();
    await settle();
    list.focusSearch();
    expect(inWhich()).toBe(bar());

    inBar('.close').click();
    await settle();
    list.focusSearch();
    expect(inWhich()).toBe(
      fields().find((one) => !one.inBar() && one.of() === list),
    );
  });

  it('keeps the open search while its few hits bring the list back to the top', async () => {
    await roll(true);
    inBar('ion-button.search').click();
    await settle();
    await roll(false);
    expect(inBar('ion-searchbar')).not.toBeNull();
    expect(find<HTMLElement>('.search-row').hidden).toBeTrue();
  });

  it('gets the title smaller once rolled, laid out so that it ends where it is cut', async () => {
    const heading = find('h1');
    expect(heading.classList).not.toContain('small');
    await roll(true);
    expect(heading.classList).toContain('small');
    const words = heading.querySelector('span');
    expect(words.offsetWidth).toBeCloseTo(heading.clientWidth / 0.72, -1);
  });

  it('gets it smaller at the top, too, where it does not fit, and lets it wrap without a search', async () => {
    const bar = find('app-bar-title');
    bar.style.width = '60px';
    host.filterLabel.set('Other');
    await settle();
    expect(find('h1').classList).toContain('small');

    host.searchable.set(false);
    host.filterLabel.set('');
    await settle();
    expect(find('h1').classList).not.toContain('small');
    expect(find('h1').offsetHeight).toBeGreaterThan(0);
    expect(find('h1').classList).toContain('wraps');
  });

  it('is as small at the top as rolled and in the middle beside "×" where it is no list', async () => {
    host.centred.set(true);
    host.filterLabel.set('');
    await settle();
    const bar = find('app-bar-title');
    bar.style.width = '320px';
    bar.style.setProperty('--bq-touch-target', '44px');
    bar.style.setProperty('--bq-type-head-title', '17px');
    const words = document.createRange();
    const middle = () => {
      words.selectNodeContents(inBar('h1 span'));
      const { left, width } = words.getBoundingClientRect();
      return left + width / 2 - bar.getBoundingClientRect().left;
    };

    // The button before it takes 44, so the middle of the screen is 22 nearer.
    expect(middle()).toBeCloseTo((320 - 44) / 2, 0);
    expect(getComputedStyle(inBar('h1')).fontSize).toBe('17px');
    expect(inBar('h1').classList).not.toContain('small');
    await roll(true);
    expect(inBar('h1').classList).not.toContain('small');
    expect(nameOf(inBar('ion-button'))).toBe('Brühungen durchsuchen');
  });

  it('stops watching when it goes', () => {
    fixture.destroy();
    expect(stopped).toBeGreaterThan(0);
  });
});
