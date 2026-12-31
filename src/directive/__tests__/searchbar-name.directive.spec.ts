import { Component, CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { closeOutline, searchOutline } from 'ionicons/icons';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { refreshTextScale } from '../../classes/angular/text-scale';
import { SearchbarNameDirective } from '../searchbar-name.directive';

/**
 * Ionic's components do not load in unit tests, so the directive runs on a
 * stand-in element here, with the field and clear button ion-searchbar
 * renders into the light DOM. e2e/a11y-texts.spec.ts covers the real one.
 */
@Component({
  imports: [SearchbarNameDirective],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `<test-searchbar [searchName]="name()">
      <input class="searchbar-input" aria-label="search text" />
      <button class="searchbar-clear-button" aria-label="reset"></button>
    </test-searchbar>
    <test-searchbar class="named" [searchName]="name()" namePlaceholder>
      <input class="searchbar-input" />
    </test-searchbar>`,
})
class HostComponent {
  public readonly name = signal('Bohnen durchsuchen');
}

describe('SearchbarNameDirective', () => {
  let fixture: ComponentFixture<HostComponent>;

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
    TestBed.overrideDirective(SearchbarNameDirective, {
      set: { selector: 'test-searchbar[searchName]' },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      A11Y: { CLEAR_SEARCH: 'Suche leeren' },
      LIST_HEAD_SEARCH_SHORT: 'Suchen',
    });
    translate.setTranslation('en', { A11Y: { CLEAR_SEARCH: 'Clear search' } });
    translate.use('de');
    fixture = TestBed.createComponent(HostComponent);
    await settle();
  });

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function nameOf(selector: string): string | null {
    return (fixture.nativeElement as HTMLElement)
      .querySelector(selector)
      .getAttribute('aria-label');
  }

  it('names the field after what it searches and the clear button in the app language', () => {
    expect(nameOf('input')).toBe('Bohnen durchsuchen');
    expect(nameOf('button')).toBe('Suche leeren');
  });

  it('follows the name and the app language', async () => {
    fixture.componentInstance.name.set('Search beans');
    TestBed.inject(TranslateService).use('en');
    await settle();

    expect(nameOf('input')).toBe('Search beans');
    expect(nameOf('button')).toBe('Clear search');
  });

  it('shows the name as the placeholder where it fits, else and at large text the short word', async () => {
    const field = (fixture.nativeElement as HTMLElement).querySelector<
      HTMLElement & { placeholder?: string }
    >('.named');
    field.style.display = 'block';
    const input = field.querySelector('input');
    input.style.font = '16px sans-serif';
    input.style.padding = '0';
    input.style.border = '0';

    field.style.width = '400px';
    resized();
    await settle();
    expect(field.placeholder).toBe('Bohnen durchsuchen');

    field.style.width = '40px';
    resized();
    await settle();
    expect(field.placeholder).toBe('Suchen');

    field.style.width = '400px';
    resized();
    document.documentElement.style.fontSize = '200%';
    refreshTextScale(document);
    try {
      await settle();
      expect(field.placeholder).toBe('Suchen');
    } finally {
      document.documentElement.style.fontSize = '';
      refreshTextScale(document);
    }
    await settle();
    expect(field.placeholder).toBe('Bohnen durchsuchen');
  });

  it('leaves the placeholder of a field without the option alone', () => {
    const field = (fixture.nativeElement as HTMLElement).querySelector<
      HTMLElement & { placeholder?: string }
    >('test-searchbar:not(.named)');
    expect(field.placeholder).toBeUndefined();
  });

  it('draws its signs as outlines', () => {
    const field = (fixture.nativeElement as HTMLElement).querySelector<
      HTMLElement & { searchIcon?: string; clearIcon?: string }
    >('test-searchbar');
    expect(field.searchIcon).toBe(searchOutline);
    expect(field.clearIcon).toBe(closeOutline);
  });
});
