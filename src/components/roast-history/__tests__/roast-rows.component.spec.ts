import { ComponentFixture, TestBed } from '@angular/core/testing';

import {
  roastHistory,
  roastIndex,
} from '../../../stores/roasts/roast-history-rules';
import {
  GENE,
  machineProviders,
  MachineStores,
  NANO,
  restoreLocale,
  roasted,
  useEnglish,
} from '../../../test-utils/roasting-machine-fixture';
import { RoastRowsComponent } from '../roast-rows.component';

describe('RoastRowsComponent', () => {
  afterEach(restoreLocale);

  let fixture: ComponentFixture<RoastRowsComponent>;
  let stores: MachineStores;

  const element = () => fixture.nativeElement as HTMLElement;
  const plain = (text: string | null | undefined) =>
    (text ?? '').replace(/\s+/g, ' ').trim();
  const beans = [
    roasted('kenya', 'nano', 12),
    roasted('kenya', 'gene', 8, { green: 92, roasted: 78 }, 'bag'),
    roasted('kenya', 'gene', 8, { green: 92, roasted: 78 }, 'bag'),
    roasted('kenya', 'deleted', 4),
  ];

  function show(at: 'green' | 'machine', max = 5) {
    const history = roastHistory(
      roastIndex(stores.beans()).byGreenBean.get('kenya') ?? [],
      max,
    );
    fixture = TestBed.createComponent(RoastRowsComponent);
    fixture.componentRef.setInput('rows', history.rows);
    fixture.componentRef.setInput('total', history.total);
    fixture.componentRef.setInput('at', at);
    fixture.detectChanges();
  }

  beforeEach(() => {
    const setup = machineProviders([NANO, GENE], beans);
    stores = setup.stores;
    TestBed.configureTestingModule({ providers: setup.providers });
    useEnglish();
  });

  it('shows a row per roast at a green bean, with the machine at its end', () => {
    show('green');

    const rows = [...element().querySelectorAll('ion-item.roast')];
    expect(
      rows.map((row) =>
        [...row.querySelectorAll('.parts .piece')]
          .map((piece) => plain(piece.textContent))
          .join(' · '),
      ),
    ).toEqual([
      'Dec 12 · 250 g → 212 g · 15.2 % · Kaffelogic Nano 7',
      'Dec 8 · 184 g → 156 g · 15.2 % · 2 portions · Gene Café CBR-101',
      // A deleted machine is left out.
      'Dec 4 · 250 g → 212 g · 15.2 %',
    ]);
    expect(element().querySelector('.title')).toBeNull();
    expect(element().querySelector('ion-item.all')).toBeNull();
  });

  it('sets the date in bold and the portions and machine quieter at a green bean', () => {
    show('green');

    const second = element().querySelectorAll('ion-item.roast')[1];
    const parts = (selector: string) =>
      [...second.querySelectorAll(selector)].map((part) =>
        plain(part.textContent),
      );
    expect(parts('.parts.dated .piece.lead')).toEqual(['Dec 8']);
    expect(parts('.parts .quiet .piece')).toEqual([
      '2 portions',
      'Gene Café CBR-101',
    ]);
  });

  it('sets nothing in bold at a roast without a date', () => {
    stores.beans.set([{ ...roasted('kenya', 'nano', 1), roastingDate: '' }]);
    show('green');

    expect(element().querySelector('.parts.dated')).toBeNull();
    expect(plain(element().querySelector('.parts .piece')?.textContent)).toBe(
      '250 g → 212 g',
    );
  });

  it('keeps the rows of a group of a detail off a card of their own', () => {
    show('green');
    fixture.componentRef.setInput('inCard', true);
    fixture.detectChanges();

    expect(element().classList).toContain('in-card');
  });

  it('puts the green bean above each row at a machine', () => {
    show('machine');

    expect(
      plain(element().querySelector('ion-item.roast .title')?.textContent),
    ).toBe('Kenya Kiambu');
    // Under the green bean no date stands out.
    expect(element().querySelector('.parts.dated')).toBeNull();
  });

  it('ends a shortened history with "All roasts" and its count', () => {
    show('green', 2);
    let all = 0;
    fixture.componentInstance.all.subscribe(() => all++);

    const row = element().querySelector<HTMLElement>('ion-item.all');
    expect(plain(row?.querySelector('.count')?.textContent)).toBe('3');
    expect(plain(row?.querySelector('.visually-hidden')?.textContent)).toBe(
      'All roasts, 3',
    );
    row?.click();
    expect(all).toBe(1);
  });

  it('opens the roasted bean of a row', async () => {
    show('green');

    element().querySelector<HTMLElement>('ion-item.roast')?.click();
    await fixture.whenStable();

    expect(stores.detailBean).toHaveBeenCalledTimes(1);
    expect(stores.detailBean.calls.mostRecent().args[0].config.uuid).toBe(
      beans[0].config.uuid,
    );
  });
});
