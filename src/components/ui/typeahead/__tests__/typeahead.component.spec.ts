import { Component, provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import {
  Suggest,
  ISuggestion as Suggestion,
  ISuggestionGroups as SuggestionGroups,
} from '../../../../interfaces/suggestion/iSuggestion';
import { nextActive } from '../combobox';
import {
  listPlace,
  TypeaheadComponent,
  typeaheadLimit,
  visibleSpan,
} from '../typeahead.component';

function suggestion(
  value: string,
  count = 0,
  parts: Partial<Suggestion> = {},
): Suggestion {
  return {
    value,
    text: value,
    before: '',
    match: value.slice(0, 2),
    after: value.slice(2),
    alias: '',
    count,
    ...parts,
  };
}

const GROUPS: SuggestionGroups = {
  own: [suggestion('Kenia', 5), suggestion('Kenya', 1)],
  known: [
    suggestion('Gesha', 0, {
      match: '',
      after: '',
      before: 'Gesha',
      alias: 'Geisha',
    }),
  ],
};

@Component({
  template: `
    <app-typeahead
      (countChange)="counts.push($event)"
      (picked)="picked.push($event)"
      [suggest]="suggest"
    >
      <label>Country <input class="field" /></label>
      <input aria-label="Weight" class="other" />
    </app-typeahead>
  `,
  imports: [TypeaheadComponent],
})
class HostComponent {
  public groups: SuggestionGroups = GROUPS;
  public readonly suggest = jasmine
    .createSpy<Suggest>('suggest')
    .and.callFake((text) =>
      text === '' ? { own: [], known: [] } : this.groups,
    );
  public readonly picked: string[] = [];
  public readonly counts: number[] = [];
}

describe('typeaheadLimit', () => {
  const cases: [number, number][] = [
    [1, 8],
    [1.3, 8],
    [1.99, 8],
    [2, 4],
    [3.1, 4],
  ];
  for (const [scale, limit] of cases) {
    it(`shows ${limit} at a text size of ${scale * 100} %`, () => {
      expect(typeaheadLimit(scale)).toBe(limit);
    });
  }
});

describe('listPlace', () => {
  const view = { top: 100, bottom: 500 };

  it('opens below the field where the list fits there', () => {
    expect(listPlace({ top: 150, bottom: 200 }, view, 200)).toEqual({
      above: false,
      room: 300,
    });
  });

  it('opens above a field low on the screen, as high as the room there', () => {
    expect(listPlace({ top: 400, bottom: 450 }, view, 200)).toEqual({
      above: true,
      room: 300,
    });
  });

  it('stays below where it fits nowhere and below has more room', () => {
    expect(listPlace({ top: 250, bottom: 300 }, view, 400)).toEqual({
      above: false,
      room: 200,
    });
  });
});

describe('visibleSpan', () => {
  it('is the content of the page where the field is in one', () => {
    const content = document.createElement('ion-content');
    content.style.cssText =
      'display: block; position: fixed; top: 40px; height: 100px;';
    const field = content.appendChild(document.createElement('input'));
    document.body.appendChild(content);

    expect(visibleSpan(field)).toEqual({ top: 40, bottom: 140 });
    content.remove();
  });

  it('is the visible window elsewhere', () => {
    const viewport = window.visualViewport;
    expect(visibleSpan(document.body)).toEqual({
      top: viewport.offsetTop,
      bottom: viewport.offsetTop + viewport.height,
    });
  });
});

describe('nextActive', () => {
  const cases: [number, 1 | -1, number][] = [
    [-1, 1, 0],
    [-1, -1, 2],
    [0, 1, 1],
    [2, 1, 0],
    [0, -1, 2],
  ];
  for (const [active, step, next] of cases) {
    it(`moves from ${active} by ${step} to ${next} of 3`, () => {
      expect(nextActive(active, 3, step)).toBe(next);
    });
  }
});

describe('TypeaheadComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  const keysAround: string[] = [];

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideTranslateService(), provideZonelessChangeDetection()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      SUGGESTIONS_LIST_A11Y: 'Suggestions',
      SUGGESTIONS_OWN: 'Yours',
      SUGGESTIONS_KNOWN: 'Known',
      SUGGESTIONS_USED_ONE: 'used {{count}} time',
      SUGGESTIONS_USED_OTHER: 'used {{count}} times',
    });
    translate.use('en');
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
    // The native field is found after the first render.
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    keysAround.length = 0;
    root().addEventListener('keydown', (event) => keysAround.push(event.key));
  });

  afterEach(() => {
    document.documentElement.style.fontSize = '';
  });

  function root(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function field(name = 'field'): HTMLInputElement {
    return root().querySelector(`.${name}`);
  }

  function focus(name = 'field'): void {
    field(name).dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    fixture.detectChanges();
  }

  function type(value: string, name = 'field'): void {
    field(name).value = value;
    field(name).dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  }

  function press(key: string, name = 'field'): KeyboardEvent {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
    });
    field(name).dispatchEvent(event);
    fixture.detectChanges();
    return event;
  }

  function listbox(): HTMLElement | null {
    return root().querySelector('[role="listbox"]');
  }

  function options(): HTMLElement[] {
    return Array.from(root().querySelectorAll<HTMLElement>('[role="option"]'));
  }

  function selected(): string[] {
    return options()
      .filter((option) => option.getAttribute('aria-selected') === 'true')
      .map((option) => option.querySelector('.value').textContent);
  }

  it('should make the field a combobox for a list before it gets focus', () => {
    expect(field().getAttribute('role')).toBe('combobox');
    expect(field().getAttribute('aria-autocomplete')).toBe('list');
    expect(field().getAttribute('aria-expanded')).toBe('false');
    expect(field().hasAttribute('aria-controls')).toBeFalse();
  });

  it('should show nothing before the user types', () => {
    focus();

    expect(listbox()).toBeNull();
    expect(host.suggest).not.toHaveBeenCalled();
  });

  it('should list the own and the known values as named groups of a named listbox', () => {
    focus();
    type('ke');

    expect(listbox().getAttribute('aria-label')).toBe('Suggestions');
    expect(field().getAttribute('aria-expanded')).toBe('true');
    expect(field().getAttribute('aria-controls')).toBe(listbox().id);
    const groups = Array.from(listbox().querySelectorAll('[role="group"]'));
    // Each group is named by its visible head, which is no option.
    expect(
      groups.map(
        (group) =>
          document.getElementById(group.getAttribute('aria-labelledby'))
            .textContent,
      ),
    ).toEqual(['Yours', 'Known']);
    // The head is not read as a row of its own, only as the name.
    expect(
      groups.map((group) =>
        group.querySelector('.head').getAttribute('aria-hidden'),
      ),
    ).toEqual(['true', 'true']);
    expect(
      groups.map((group) => group.querySelectorAll('[role="option"]').length),
    ).toEqual([2, 1]);
  });

  it('should mark the match in bold and name the alias that matched', () => {
    focus();
    type('ke');

    expect(
      options().map((option) => option.querySelector('strong')?.textContent),
    ).toEqual(['Ke', 'Ke', undefined]);
    expect(options()[2].querySelector('.value').textContent).toBe(
      'Gesha · Geisha',
    );
  });

  it('should show how often an own value is used, and say it in words', () => {
    focus();
    type('ke');

    const [kenia, kenya, gesha] = options();
    expect(kenia.querySelector('.count').textContent).toBe('5×');
    expect(kenia.querySelector('.count').getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(kenia.querySelector('.visually-hidden').textContent).toBe(
      ', used 5 times',
    );
    expect(kenya.querySelector('.visually-hidden').textContent).toBe(
      ', used 1 time',
    );
    expect(gesha.querySelector('.count')).toBeNull();
  });

  it('should ask for 8 suggestions, and for 4 at twice the text size', () => {
    focus();
    type('k');
    expect(host.suggest).toHaveBeenCalledWith('k', 8);

    document.documentElement.style.fontSize = '200%';
    focus();
    type('ke');
    expect(host.suggest).toHaveBeenCalledWith('ke', 4);
  });

  it('should move through the options with the arrow keys and wrap around', () => {
    focus();
    type('ke');

    expect(press('ArrowDown').defaultPrevented).toBeTrue();
    expect(selected()).toEqual(['Kenia']);
    expect(field().getAttribute('aria-activedescendant')).toBe(options()[0].id);
    press('ArrowDown');
    press('ArrowDown');
    expect(selected()).toEqual(['Gesha · Geisha']);
    expect(field().getAttribute('aria-activedescendant')).toBe(options()[2].id);
    press('ArrowDown');
    expect(selected()).toEqual(['Kenia']);
    press('ArrowUp');
    expect(selected()).toEqual(['Gesha · Geisha']);
  });

  it('should start at the last option with the up arrow', () => {
    focus();
    type('ke');
    press('ArrowUp');

    expect(selected()).toEqual(['Gesha · Geisha']);
  });

  it('should pick the active option with Enter and close the list', () => {
    host.groups = {
      own: [suggestion('SL28', 2, { text: 'Bourbon, SL28' })],
      known: [],
    };
    focus();
    type('Bourbon, sl');
    press('ArrowDown');

    expect(press('Enter').defaultPrevented).toBeTrue();
    expect(host.picked).toEqual(['Bourbon, SL28']);
    expect(listbox()).toBeNull();
    expect(field().getAttribute('aria-expanded')).toBe('false');
    expect(field().hasAttribute('aria-activedescendant')).toBeFalse();
  });

  it('should leave Enter alone while no option is active', () => {
    focus();
    type('ke');

    expect(press('Enter').defaultPrevented).toBeFalse();
    expect(host.picked).toEqual([]);
    expect(listbox()).not.toBeNull();
  });

  it('should close the list with Escape without closing what the field is in', () => {
    focus();
    type('ke');

    expect(press('Escape').defaultPrevented).toBeTrue();
    expect(listbox()).toBeNull();
    expect(keysAround).not.toContain('Escape');
  });

  it('should let keys through while the list is closed', () => {
    focus();
    expect(press('Escape').defaultPrevented).toBeFalse();
    expect(press('ArrowDown').defaultPrevented).toBeFalse();

    expect(keysAround).toEqual(['Escape', 'ArrowDown']);
  });

  it('should pick a tapped option, also on its bold part, and keep the focus in the field', () => {
    focus();
    type('ke');
    const down = new MouseEvent('mousedown', {
      bubbles: true,
      cancelable: true,
    });
    options()[1].querySelector('strong').dispatchEvent(down);
    options()[1].querySelector('strong').click();
    fixture.detectChanges();

    expect(down.defaultPrevented).toBeTrue();
    expect(host.picked).toEqual(['Kenya']);
    expect(listbox()).toBeNull();
  });

  it('should keep the focus in the field on a tap on a group head', () => {
    focus();
    type('ke');
    const down = new MouseEvent('mousedown', {
      bubbles: true,
      cancelable: true,
    });
    root().querySelector('.head').dispatchEvent(down);
    root().querySelector<HTMLElement>('.head').click();
    fixture.detectChanges();

    expect(down.defaultPrevented).toBeTrue();
    expect(host.picked).toEqual([]);
    expect(listbox()).not.toBeNull();
  });

  it('should leave a tap outside the list alone', () => {
    const down = new MouseEvent('mousedown', {
      bubbles: true,
      cancelable: true,
    });
    field().dispatchEvent(down);

    expect(down.defaultPrevented).toBeFalse();
  });

  it('should close the list when the field is left', () => {
    focus();
    type('ke');
    field().dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    fixture.detectChanges();

    expect(listbox()).toBeNull();
  });

  it('should report the number of suggestions when it changes', () => {
    focus();
    type('k');
    type('ke');
    host.groups = { own: [suggestion('Kenia', 5)], known: [] };
    type('ken');
    press('Escape');

    expect(host.counts).toEqual([3, 1, 0]);
  });

  it('should open the list above a field at the bottom of the screen, no higher than the room there', async () => {
    const box = root().querySelector<HTMLElement>('app-typeahead');
    box.style.cssText = 'position: fixed; inset-inline: 0; bottom: 0;';
    focus();
    type('ke');
    await fixture.whenStable();

    const list = listbox();
    const top = field().getBoundingClientRect().top;
    expect(list.classList).toContain('above');
    expect(list.getBoundingClientRect().bottom).toBeCloseTo(top, 0);
    expect(list.style.getPropertyValue('--typeahead-room')).toBe(`${top}px`);
  });

  it('should open the list below a field at the top of the screen', async () => {
    const box = root().querySelector<HTMLElement>('app-typeahead');
    box.style.cssText = 'position: fixed; inset-inline: 0; top: 0;';
    focus();
    type('ke');
    await fixture.whenStable();

    const list = listbox();
    expect(list.classList).not.toContain('above');
    expect(list.getBoundingClientRect().top).toBeCloseTo(
      field().getBoundingClientRect().bottom,
      0,
    );
  });

  it('should suggest nothing for another field inside', () => {
    focus('other');
    type('ke', 'other');
    press('ArrowDown', 'other');

    expect(listbox()).toBeNull();
    expect(field('other').hasAttribute('role')).toBeFalse();
    expect(host.suggest).not.toHaveBeenCalled();
  });
});
