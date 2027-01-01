import { ComponentFixture, TestBed } from '@angular/core/testing';

import {
  BEHMOR,
  BULLET,
  GENE,
  Machine,
  machineProviders,
  MachineStores,
  NANO,
  restoreLocale,
  roasted,
  UNNAMED,
  useEnglish,
} from '../../../../../test-utils/roasting-machine-fixture';
import { RoastingMachineCardComponent } from '../roasting-machine-card.component';

describe('RoastingMachineCardComponent', () => {
  afterEach(restoreLocale);

  let fixture: ComponentFixture<RoastingMachineCardComponent>;
  let stores: MachineStores;

  const element = () => fixture.nativeElement as HTMLElement;
  // Spaces that keep words together read as plain spaces here.
  const plain = (text: string | null | undefined) =>
    (text ?? '').replace(/\s+/g, ' ').trim();
  const sub = () =>
    [...element().querySelectorAll('.sub .part')]
      .map((part) => plain(part.textContent))
      .join(' · ');
  const said = () =>
    plain(element().querySelector('button.head .title')?.textContent);
  const buttons = () =>
    [...element().querySelectorAll('app-card-actions button.pill')].map(
      (button) => plain(button.textContent),
    );

  async function show(machine: Machine, expanded = false) {
    fixture = TestBed.createComponent(RoastingMachineCardComponent);
    fixture.componentRef.setInput('machine', machine);
    fixture.componentRef.setInput('expanded', expanded);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    const setup = machineProviders([NANO, GENE, BULLET, BEHMOR, UNNAMED]);
    stores = setup.stores;
    TestBed.configureTestingModule({ providers: setup.providers });
    useEnglish();
  });

  it('shows its roasts, the frozen portions of a bag once, and the day of the last one', async () => {
    await show(NANO);

    expect(sub()).toBe('6 roasts · last Dec 12');
    expect(said()).toContain(', 6 roasts, last roasted on December 12');
  });

  it('names no last roast where no roast has a date', async () => {
    stores.beans.set([{ ...roasted('kenya', 'gene', 1), roastingDate: '' }]);
    await show(GENE);

    expect(sub()).toBe('1 roast');
    expect(said()).toContain(', 1 roast');
    expect(said()).not.toContain('last roasted');
  });

  it('says "0 roasts" for a machine that never roasted', async () => {
    await show(BULLET);

    expect(sub()).toBe('0 roasts');
  });

  it('shows its photo, and a flame without one', async () => {
    await show(NANO);
    expect(element().querySelector('app-thumb async-image')).not.toBeNull();

    await show(GENE);
    expect(element().querySelector('app-thumb async-image')).toBeNull();
    expect(element().querySelector('app-thumb ion-icon')).not.toBeNull();
  });

  it('opened, shows the green coffee roasted and edit with details', async () => {
    await show(NANO, true);

    expect(element().querySelector('.bq-facts dt')?.textContent?.trim()).toBe(
      'Roast quantity',
    );
    expect(
      element().querySelector('.bq-facts dd [aria-hidden]')?.textContent,
    ).toBe('1,180\u00a0g green beans');
    expect(
      element().querySelector('.bq-facts dd .visually-hidden')?.textContent,
    ).toBe('1,180 grams of green beans');
    expect(buttons()).toEqual(['Edit', 'Details']);
  });

  it('opened when archived, offers to take it out of the archive and says it is archived', async () => {
    await show(BEHMOR, true);

    expect(buttons()).toEqual(['Edit', 'Unarchive']);
    expect(said()).toContain('archived');
    expect(
      element().querySelector('.bq-facts dd [aria-hidden]')?.textContent,
    ).toBe('–');
  });

  it('leads its line with "Archived" among current machines, as a hit of the search', async () => {
    await show(BEHMOR);
    expect(sub()).toBe('0 roasts');

    fixture.componentRef.setInput('archivedFirst', true);
    fixture.detectChanges();
    expect(sub()).toBe('Archived · 0 roasts');
  });

  it('never shows an empty name for a machine stored without one', async () => {
    await show(UNNAMED);

    expect(said()).toContain('Roasting machine without a name');
  });

  it('reports the buttons of its bar', async () => {
    await show(NANO, true);
    const actions: string[] = [];
    fixture.componentInstance.action.subscribe((role) => actions.push(role));

    (
      element().querySelectorAll(
        'app-card-actions button.pill',
      )[1] as HTMLElement
    ).click();

    expect(actions).toEqual(['DETAIL']);
  });
});
