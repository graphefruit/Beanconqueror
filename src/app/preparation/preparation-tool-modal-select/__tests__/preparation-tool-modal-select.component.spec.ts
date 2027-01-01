import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { PreparationToolModalSelectComponent } from '../preparation-tool-modal-select.component';

function tool(uuid: string, name: string, archived = false) {
  return { name, archived, config: { uuid, unix_timestamp: 1 } };
}

const V60 = {
  config: { uuid: 'v60' },
  tools: [
    tool('paper', 'Paper filter'),
    tool('cloth', 'Cloth filter', true),
    tool('metal', 'Metal filter'),
  ],
};
const JEBENA = { config: { uuid: 'jebena' }, tools: [tool('pot', 'Pot')] };

describe('PreparationToolModalSelectComponent', () => {
  let dismiss: jasmine.Spy;
  let entries: ReturnType<typeof signal<unknown[]>>;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    entries = signal<unknown[]>([V60, JEBENA]);
    TestBed.configureTestingModule({
      imports: [PreparationToolModalSelectComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss } },
        { provide: PreparationStore, useValue: { entries } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function render(inputs: Record<string, unknown>) {
    const fixture = TestBed.createComponent(
      PreparationToolModalSelectComponent,
    );
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const labels = () =>
      [...element.querySelectorAll('.choice-label')].map((label) =>
        label.textContent?.trim(),
      );
    const archive = () =>
      element.querySelector<HTMLElement>('app-fold-section button');
    const search = async (text: string) => {
      element
        .querySelector('ion-searchbar')
        ?.dispatchEvent(
          new CustomEvent('ionInput', { detail: { value: text } }),
        );
      await fixture.whenStable();
    };
    return {
      fixture,
      element,
      labels,
      archive,
      search,
      chooser: fixture.componentInstance,
    };
  }

  it('offers the current tools of the method, the archived ones folded below', async () => {
    const { fixture, element, labels, archive, chooser } = await render({
      showFinished: true,
      preparationId: 'v60',
      selectedValues: ['metal'],
    });

    expect(element.querySelector('h1')?.textContent?.trim()).toBe(
      en.BREW.PLACE_HOLDER.BREW_DATA_PREPARATION_METHOD_TOOL,
    );
    expect(labels()).toEqual(['Paper filter', 'Metal filter']);
    expect(
      [...element.querySelectorAll('ion-checkbox')].map((box) => box.checked),
    ).toEqual([false, true]);
    expect(chooser.multipleSelection()).toEqual({ metal: true });
    expect(archive()?.querySelector('.visually-hidden')?.textContent).toBe(
      'Archive, 1 accessory',
    );

    archive()?.click();
    await fixture.whenStable();
    expect(labels()).toEqual(['Paper filter', 'Metal filter', 'Cloth filter']);
  });

  it('shows an archived tool that is chosen at once', async () => {
    const { labels } = await render({
      showFinished: true,
      preparationId: 'v60',
      selectedValues: ['cloth'],
    });

    expect(labels()).toContain('Cloth filter');
  });

  it('leaves the archive out unless asked for, and keeps what is chosen of it', async () => {
    const { archive, labels, search, chooser } = await render({
      preparationId: 'v60',
      selectedValues: ['cloth'],
    });

    expect(archive()).toBeNull();
    await search('cloth');
    expect(labels()).toEqual([]);
    chooser.choose();
    expect(dismiss.calls.mostRecent().args[0].selected_values).toEqual([
      'cloth',
    ]);
  });

  it('looks for a tool among the current and the archived ones, and can be reset', async () => {
    const { fixture, element, labels, archive, search } = await render({
      showFinished: true,
      preparationId: 'v60',
    });

    await search('METAL ');
    expect(labels()).toEqual(['Metal filter']);
    expect(archive()).toBeNull();

    await search('cloth');
    expect(labels()).toEqual(['Cloth filter']);

    await search('grinder');
    expect(labels()).toEqual([]);
    const none = element.querySelector('app-empty-state');
    expect(none?.querySelector('[role="status"]')?.textContent?.trim()).toBe(
      'No accessory matches “grinder”.',
    );

    none?.querySelector('button')?.click();
    await fixture.whenStable();
    expect(labels()).toEqual(['Paper filter', 'Metal filter']);
    expect(archive()?.getAttribute('aria-expanded')).toBe('false');
  });

  it('returns the ticked tools in the order of the tools, not of the taps', async () => {
    const { chooser, element, fixture } = await render({
      showFinished: true,
      preparationId: 'v60',
      selectedValues: ['gone'],
    });

    chooser.tick('metal', true);
    chooser.tick('paper', true);
    chooser.tick('cloth', true);
    chooser.tick('paper', false);
    await fixture.whenStable();
    element.querySelector<HTMLElement>('app-sheet-keys button')?.click();

    expect(dismiss).toHaveBeenCalledOnceWith(
      {
        selected_values: ['cloth', 'metal'],
        selected_text: 'Cloth filter, Metal filter',
      },
      undefined,
      PreparationToolModalSelectComponent.COMPONENT_ID,
    );
  });

  it('offers the tools of several methods, in the order asked for', async () => {
    const { labels, chooser } = await render({
      preparationIds: ['jebena', 'gone', 'v60'],
      selectedValues: ['pot', 'paper'],
    });

    expect(labels()).toEqual(['Pot', 'Paper filter', 'Metal filter']);
    chooser.choose();
    expect(dismiss.calls.mostRecent().args[0]).toEqual({
      selected_values: ['pot', 'paper'],
      selected_text: 'Pot, Paper filter',
    });
  });

  it('shows no tools for a method that is no longer stored, and follows the store', async () => {
    const { fixture, element, labels } = await render({
      preparationId: 'v60',
    });
    entries.set([JEBENA]);
    await fixture.whenStable();

    expect(labels()).toEqual([]);
    expect(element.querySelector('app-empty-state')?.textContent?.trim()).toBe(
      en.NO_ENTRIES_FOUND,
    );
  });

  it('closes without a choice', async () => {
    const { chooser } = await render({ preparationId: 'v60' });

    chooser.dismiss();

    expect(dismiss).toHaveBeenCalledOnceWith(
      undefined,
      undefined,
      PreparationToolModalSelectComponent.COMPONENT_ID,
    );
  });
});
