import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import {
  ISuggestion,
  ISuggestionGroups,
} from '../../../../interfaces/suggestion/iSuggestion';
import { TypeaheadComponent } from '../typeahead.component';

const PROFILES = ['4 pours of 60 g', 'Preinfusion 8 s', 'Blooming'];

function suggestion(value: string): ISuggestion {
  return {
    value,
    text: value,
    before: value,
    match: '',
    after: '',
    alias: '',
    count: 1,
  };
}

@Component({
  imports: [TypeaheadComponent],
  template: `<app-typeahead
    [onFocus]="onFocus()"
    [suggest]="suggest"
    (picked)="field.value = $event"
    (countChange)="counts.push($event)"
  >
    <input #field aria-label="Profile" />
  </app-typeahead>`,
})
class HostComponent {
  public readonly onFocus = signal(true);
  public readonly counts: number[] = [];
  public readonly asked: string[] = [];
  public profiles = PROFILES;

  /** The newest first, as many as there are for an empty text. */
  protected readonly suggest = (
    text: string,
    limit: number,
  ): ISuggestionGroups => {
    this.asked.push(text);
    const own = this.profiles.filter((profile) =>
      profile.toLowerCase().includes(text.toLowerCase()),
    );
    return { own: own.slice(0, limit).map(suggestion), known: [] };
  };
}

describe('TypeaheadComponent that opens with the focus', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  function field(): HTMLInputElement {
    return (fixture.nativeElement as HTMLElement).querySelector('input');
  }

  function shown(): string[] {
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll(
        '[role="option"] .value',
      ),
    ].map((option) => option.textContent.trim());
  }

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function type(text: string): Promise<void> {
    field().value = text;
    field().dispatchEvent(new Event('input', { bubbles: true }));
    await render();
  }

  async function press(key: string): Promise<void> {
    field().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    await render();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideTranslateService()],
    });
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.append(fixture.nativeElement as HTMLElement);
    await render();
  });

  afterEach(() => (fixture.nativeElement as HTMLElement).remove());

  it('shows the newest texts before a letter is typed, and says how many', async () => {
    field().focus();
    await render();

    expect(shown()).toEqual(PROFILES);
    expect(host.asked).toEqual(['']);
    expect(host.counts).toEqual([3]);
    expect(field().getAttribute('aria-expanded')).toBe('true');
  });

  it('shows the texts that go with what is typed', async () => {
    field().focus();
    await type('pre');

    expect(shown()).toEqual(['Preinfusion 8 s']);
  });

  it('shows others than the one that stands in the field', async () => {
    field().value = 'Blooming';
    field().focus();
    await render();

    expect(shown()).toEqual(['4 pours of 60 g', 'Preinfusion 8 s']);
  });

  it('stays closed where the only text stands in the field already', async () => {
    host.profiles = ['Blooming'];
    field().value = 'Blooming';
    field().focus();
    await render();

    expect(shown()).toEqual([]);
    expect(field().getAttribute('aria-expanded')).toBe('false');
  });

  it('opens again with a tap on the field once it was closed', async () => {
    field().focus();
    await press('Escape');
    expect(shown()).toEqual([]);

    field().click();
    await render();
    expect(shown()).toEqual(PROFILES);
  });

  it('keeps what goes with the typed text when the field is tapped', async () => {
    field().focus();
    await type('pre');
    field().click();
    await render();

    expect(shown()).toEqual(['Preinfusion 8 s']);
  });

  it('finds its place again once the keyboard has taken its room', async () => {
    const box = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLElement>('app-typeahead');
    box.style.cssText = 'position: fixed; inset-inline: 0; top: 0;';
    field().focus();
    await render();
    const isAbove = () =>
      (fixture.nativeElement as HTMLElement)
        .querySelector('[role="listbox"]')
        .classList.contains('above');
    expect(isAbove()).toBeFalse();

    box.style.cssText = 'position: fixed; inset-inline: 0; bottom: 0;';
    window.dispatchEvent(new Event('resize'));
    await render();
    expect(isAbove()).toBeTrue();
  });

  it('waits for the first letter where it is not asked to', async () => {
    host.onFocus.set(false);
    await render();
    field().focus();
    field().click();
    await render();

    expect(shown()).toEqual([]);
    expect(host.asked).toEqual([]);
  });
});
