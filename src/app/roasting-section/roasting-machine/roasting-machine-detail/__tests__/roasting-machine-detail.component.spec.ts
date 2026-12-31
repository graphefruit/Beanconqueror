import { ComponentFixture, TestBed } from '@angular/core/testing';

import { UIImage } from '../../../../../services/uiImage';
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
  roasts,
  UNNAMED,
  useEnglish,
} from '../../../../../test-utils/roasting-machine-fixture';
import { RoastingMachineDetailComponent } from '../roasting-machine-detail.component';

describe('RoastingMachineDetailComponent', () => {
  afterEach(restoreLocale);

  let fixture: ComponentFixture<RoastingMachineDetailComponent>;
  let stores: MachineStores;
  let viewPhotos: jasmine.Spy;

  const element = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) =>
    element().querySelector(selector)?.textContent?.trim() ?? '';
  const values = () =>
    [...element().querySelectorAll('app-value-row .pair')].map((pair) => [
      pair.querySelector('.label')?.textContent?.trim(),
      (
        pair.querySelector('.value [aria-hidden]') ??
        pair.querySelector('.value')
      )?.textContent
        ?.replace(/\s+/g, ' ')
        .trim(),
    ]);
  const rows = () => [...element().querySelectorAll('ion-item.roast')];

  async function show(machine: Machine, titleId = '') {
    fixture = TestBed.createComponent(RoastingMachineDetailComponent);
    fixture.componentRef.setInput('machine', machine);
    fixture.componentRef.setInput('titleId', titleId);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    const setup = machineProviders([NANO, GENE, BULLET, BEHMOR, UNNAMED]);
    stores = setup.stores;
    viewPhotos = jasmine.createSpy('viewPhotos').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        ...setup.providers,
        { provide: UIImage, useValue: { viewPhotos } },
      ],
    });
    useEnglish();
  });

  it('shows the name as the page title, the photo and the numbers of its roasts', async () => {
    await show(NANO);

    expect(text('h1.title')).toBe('Kaffelogic Nano 7');
    expect(element().querySelector('button.photo')).not.toBeNull();
    expect(values()).toEqual([
      ['Roasts', '6'],
      ['Roast quantity', '1,180 g green beans'],
      ['Last roasted', 'Dec 12'],
    ]);
    expect(element().querySelectorAll('app-value-row .date').length).toBe(1);
    expect(text('app-value-row .date [aria-hidden]')).toMatch(/^Dec\s12$/);
    // One roast without green bean weight counts, adds nothing, and is named.
    expect(text('.without')).toBe('1 roast without green bean weight');
  });

  it('lists the last five roasts with their green bean, then "All roasts"', async () => {
    await show(NANO);

    expect(rows().length).toBe(5);
    expect(rows()[0].querySelector('.title')?.textContent).toBe('Kenya Kiambu');
    expect(text('ion-item.all [aria-hidden]')).toBe('All roasts');
    expect(text('ion-item.all .count')).toBe('6');
  });

  it('hands "All roasts" to its page or list, which know where it opens', async () => {
    await show(NANO);
    const all = jasmine.createSpy('allRoasts');
    fixture.componentInstance.allRoasts.subscribe(all);

    element().querySelector<HTMLElement>('ion-item.all')?.click();
    await fixture.whenStable();

    expect(all).toHaveBeenCalledTimes(1);
    expect(stores.modals.create).not.toHaveBeenCalled();
  });

  it('opens the roasted bean of a row', async () => {
    await show(NANO);

    (rows()[0] as HTMLElement).click();
    await fixture.whenStable();

    expect(stores.detailBean).toHaveBeenCalledTimes(1);
  });

  it('says that a machine never roasted, without a photo and without numbers', async () => {
    await show(BULLET);

    expect(element().querySelector('button.photo')).toBeNull();
    expect(values()).toEqual([
      ['Roasts', '0'],
      ['Roast quantity', '–'],
      ['Last roasted', '–'],
    ]);
    expect(text('.none')).toBe('No roasts yet');
    expect(rows().length).toBe(0);
    expect(element().querySelector('.without')).toBeNull();
  });

  it('has no day of the last roast where no roast has a date', async () => {
    stores.beans.set([{ ...roasted('kenya', 'gene', 1), roastingDate: '' }]);
    await show(GENE);

    expect(values()[0]).toEqual(['Roasts', '1']);
    expect(values()[2]).toEqual(['Last roasted', '–']);
  });

  it('ends an archived machine with "Unarchive"', async () => {
    await show(BEHMOR);
    let asked = 0;
    fixture.componentInstance.unarchive.subscribe(() => asked++);

    expect(text('.meta')).toBe('Archived');
    element().querySelector<HTMLElement>('ion-button.unarchive')?.click();

    expect(asked).toBe(1);
  });

  it('shows the note, and the title of the column beside the list', async () => {
    await show(NANO, 'pane-title');

    expect(element().querySelector('h2.title')?.id).toBe('pane-title');
    expect(text('.note')).toBe('Bought used\nnew fan');
  });

  it('never shows an empty title for a machine stored without a name', async () => {
    await show(UNNAMED);

    expect(text('h1.title')).toBe('Roasting machine without a name');
  });

  it('shows all photos of the machine', async () => {
    await show(NANO);

    element().querySelector<HTMLElement>('button.photo')?.click();

    expect(viewPhotos).toHaveBeenCalledTimes(1);
  });

  it('follows new roasts', async () => {
    await show(GENE);
    expect(values()[0]).toEqual(['Roasts', '1']);

    stores.beans.set([...roasts(), roasted('kenya', 'gene', 15)]);
    fixture.detectChanges();

    expect(values()[0]).toEqual(['Roasts', '2']);
    expect(values()[2]).toEqual(['Last roasted', 'Dec 15']);
  });
});
