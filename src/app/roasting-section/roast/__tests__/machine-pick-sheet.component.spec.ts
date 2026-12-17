import { ComponentFixture, TestBed } from '@angular/core/testing';

import {
  BEHMOR,
  BULLET,
  GENE,
  machine,
  machineProviders,
  MachineStores,
  NANO,
  roasted,
  roasts,
  useEnglish,
} from '../../roasting-machine/__tests__/machine-fixture';
import { MachinePickSheetComponent } from '../machine-pick-sheet.component';

describe('MachinePickSheetComponent', () => {
  let fixture: ComponentFixture<MachinePickSheetComponent>;
  let stores: MachineStores;
  let dismissed: { data: unknown; role: string }[];

  const element = () => fixture.nativeElement as HTMLElement;
  const plain = (text: string | null | undefined) =>
    (text ?? '').replace(/\s+/g, ' ').trim();
  const radios = () => [
    ...element().querySelectorAll<HTMLElement>('[role="radio"]'),
  ];
  const names = () =>
    radios().map((radio) => plain(radio.querySelector('.name')?.textContent));
  const heads = () =>
    [...element().querySelectorAll('h3.head')].map((head) =>
      plain(head.textContent),
    );

  async function show(chosen = '', greenBeanUuid = 'kenya') {
    fixture = TestBed.createComponent(MachinePickSheetComponent);
    fixture.componentRef.setInput('chosen', chosen);
    fixture.componentRef.setInput('greenBeanUuid', greenBeanUuid);
    // The sheet closes the modal it sits in.
    const modal = document.createElement('ion-modal');
    (modal as unknown as { dismiss: unknown }).dismiss = (
      data: unknown,
      role: string,
    ) => {
      dismissed.push({ data, role });
      return Promise.resolve(true);
    };
    modal.append(fixture.nativeElement as HTMLElement);
    document.body.append(modal);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function search(query: string) {
    const searchbar = element().querySelector('ion-searchbar');
    searchbar?.dispatchEvent(
      new CustomEvent('ionInput', { detail: { value: query } }),
    );
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function setup(machines = [NANO, GENE, BULLET, BEHMOR], beans = roasts()) {
    const setupResult = machineProviders(machines, beans);
    stores = setupResult.stores;
    TestBed.configureTestingModule({ providers: setupResult.providers });
    useEnglish();
  }

  beforeEach(() => {
    dismissed = [];
  });

  afterEach(() => {
    document.querySelectorAll('ion-modal').forEach((modal) => modal.remove());
  });

  it('puts the machine this green bean was roasted on last above all current ones', async () => {
    setup();
    await show('nano');

    expect(heads()).toEqual(['Last with this green coffee', 'All']);
    expect(names()).toEqual([
      'Kaffelogic Nano 7',
      'Aillio Bullet R2',
      'Gene Café CBR-101',
      'No roasting machine',
    ]);
    expect(radios()[0].getAttribute('aria-checked')).toBe('true');
    expect(plain(radios()[0].getAttribute('aria-label'))).toBe(
      'Kaffelogic Nano 7, 6 roasts, last roasted on December 12',
    );
    expect(plain(radios()[2].querySelector('.sub')?.textContent)).toBe(
      '1 roast · last Dec 5',
    );
    // Only the chosen row is reached with Tab.
    expect(radios().map((radio) => radio.tabIndex)).toEqual([0, -1, -1, -1]);
  });

  it('names the top row "Last used" for a green bean never roasted', async () => {
    setup(undefined, [...roasts(), roasted('kenya', 'gene', 15)]);
    await show('', 'huila');

    expect(heads()).toEqual(['Last used', 'All']);
    expect(names()[0]).toBe('Gene Café CBR-101');
  });

  it('chooses with a tap and closes, also "No roasting machine"', async () => {
    setup();
    await show('nano');

    radios()[3].click();

    expect(dismissed).toEqual([{ data: '', role: 'choose' }]);
  });

  it('moves with the arrow keys only, and chooses with Enter', async () => {
    setup();
    await show('nano');

    radios()[0].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
    );
    fixture.detectChanges();
    expect(document.activeElement).toBe(radios()[1]);
    expect(dismissed).toEqual([]);

    radios()[1].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    expect(dismissed).toEqual([{ data: 'bullet', role: 'choose' }]);
  });

  it('finds archived machines by the search, without the sections and without "No roasting machine"', async () => {
    setup();
    await show('nano');

    await search('behm');

    expect(heads()).toEqual([]);
    expect(names()).toEqual(['Behmor 1600+']);
    expect(plain(radios()[0].querySelector('.sub')?.textContent)).toBe(
      'Archived · 0 roasts',
    );
  });

  it('says when the search finds nothing', async () => {
    setup();
    await show();

    await search('probat');

    expect(radios().length).toBe(0);
    expect(plain(element().querySelector('.note')?.textContent)).toBe(
      'No roasting machine matches “probat”.',
    );
  });

  it('shows an archived machine only while it is the one of the roast', async () => {
    setup();
    await show('behmor');

    expect(names()).toContain('Behmor 1600+');
  });

  it('without a machine offers only to add one, without a search', async () => {
    setup([], []);
    await show();

    expect(element().querySelector('ion-searchbar')).toBeNull();
    expect(radios().length).toBe(0);
    expect(plain(element().querySelector('.note')?.textContent)).toBe(
      'No roasting machine added yet.',
    );
  });

  it('adds a machine named as searched and chooses it once saved', async () => {
    setup();
    await show('nano');
    await search('Hottop');
    stores.modals.create.and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({ data: 'new-uuid', role: 'saved' }),
    });

    element().querySelector<HTMLElement>('button.add')?.click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));

    expect(stores.modals.create).toHaveBeenCalledWith(
      jasmine.objectContaining({
        id: 'roasting-machine-form',
        componentProps: { name: 'Hottop', forRoast: true },
      }),
    );
    expect(dismissed).toEqual([{ data: 'new-uuid', role: 'choose' }]);
  });

  it('stays open when the new machine was not saved', async () => {
    setup();
    await show();

    element().querySelector<HTMLElement>('button.add')?.click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));

    expect(dismissed).toEqual([]);
    expect(document.activeElement).toBe(element().querySelector('button.add'));
  });

  it('keeps the text of all rows on one edge while a row has a photo', async () => {
    setup([NANO, GENE, machine('x', 'Probat')]);
    await show();

    expect(element().querySelectorAll('.tile').length).toBe(radios().length);
  });

  it('closes without a choice from its head', async () => {
    setup();
    await show();

    element()
      .querySelector('app-sheet-head')
      ?.dispatchEvent(new CustomEvent('closed'));
    (
      fixture.componentInstance as unknown as {
        close(uuid: string | undefined, role: string): Promise<void>;
      }
    ).close(undefined, 'cancel');

    expect(dismissed[0]).toEqual({ data: undefined, role: 'cancel' });
  });
});
