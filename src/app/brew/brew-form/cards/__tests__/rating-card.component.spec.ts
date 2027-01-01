import { Component, signal, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Announcer } from '../../../../../services/a11y/announcer.service';
import { UIFileHelper } from '../../../../../services/uiFileHelper';
import { UIImage } from '../../../../../services/uiImage';
import { UIToast } from '../../../../../services/uiToast';
import { CARD_HEADS } from '../../../../../stores/brews/brew-card-heads';
import type { FieldView } from '../../../../../stores/brews/field-view';
import type { PhotoOwner } from '../../../../../stores/photo-rules';
import { DrawnPart } from '../../../../../test-utils/drawn-part';
import { buttonsIn, tap } from '../../../../../test-utils/tap';
import {
  COFFEE_TYPE,
  missing,
  NOTE,
} from '../../fields/__tests__/example-fields';
import type { Told } from '../../told';
import { RatingCardComponent } from '../rating-card.component';
import type { RatingScale } from '../rating-rules';

const RATING: FieldView = {
  key: 'rating',
  label: 'BREW_DATA_RATING',
  text: '4',
  number: 4,
  from: 'own',
  state: 'open',
  keyboard: 'decimal',
  fresh: false,
  tools: [],
};
const LEFT_OUT: FieldView = { ...RATING, text: 'Nicht bewertet', number: -1 };
const CONCENTRATION: FieldView = {
  ...COFFEE_TYPE,
  key: 'coffee_concentration',
  label: 'BREW_DATA_COFFEE_CONCENTRATION',
  text: '',
};
const PHOTOS: FieldView = {
  ...RATING,
  key: 'attachments',
  label: 'BREW_DATA_ATTACHMENTS',
  text: '1',
  number: undefined,
};
const ALL = [RATING, NOTE, COFFEE_TYPE, CONCENTRATION, PHOTOS];

const ownerOf = (uuid: string, ...attachments: string[]): PhotoOwner => ({
  config: { uuid },
  attachments,
});

@Component({
  imports: [RatingCardComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../../theme/bq-tokens.scss',
    '../../../../../theme/_bq-blocks.scss',
    '../../../../../test-utils/drawn-part.scss',
  ],
  template: `<div class="page" [dir]="dir()" [style.width.px]="width()">
    <app-rating-card
      [title]="title()"
      [icon]="icon"
      [views]="views()"
      [scale]="scale()"
      [photos]="photos()"
      [marks]="marks()"
      [hasBest]="hasBest()"
      [name]="'Kiambu AA'"
      (told)="told.push($event)"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(358);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly title = signal(CARD_HEADS.rating.title);
  public readonly icon = CARD_HEADS.rating.icon;
  public readonly views = signal<readonly FieldView[]>(ALL);
  public readonly scale = signal<RatingScale>({ max: 5, step: 1 });
  public readonly photos = signal(ownerOf('one', 'a.jpg'));
  public readonly marks = signal({ favourite: false, best: false });
  public readonly hasBest = signal(true);
  public readonly told: Told[] = [];
}

describe('RatingCardComponent', () => {
  let page: DrawnPart<HostComponent>;
  let said: jasmine.Spy<Announcer['announce']>;
  /** Of UIImage, which knows the camera and the files. */
  let images: Record<string, jasmine.Spy>;

  beforeEach(async () => {
    images = jasmine.createSpyObj('UIImage', [
      'openPhoto',
      'pickPhotos',
      'photoAdded',
      'wasAdded',
    ]);
    images.openPhoto.and.resolveTo(undefined);
    page = new DrawnPart();
    await page.open(HostComponent, [
      { provide: UIImage, useValue: images },
      { provide: UIToast, useValue: {} },
      {
        provide: UIFileHelper,
        useValue: { getInternalFileSrc: () => Promise.resolve('') },
      },
    ]);
    said = spyOn(TestBed.inject(Announcer), 'announce');
  });
  afterEach(() => page.close());

  const stars = () => page.all<HTMLButtonElement>('[role="radio"]');
  const given = () =>
    stars().filter(({ ariaChecked }) => ariaChecked === 'true');
  const names = () => buttonsIn(page.find('.page')).map(({ name }) => name);
  const points = () => page.find<HTMLInputElement>('app-stepper input');
  const told = () => page.host.told;

  async function show(rating: FieldView, scale?: RatingScale): Promise<void> {
    page.host.views.set([rating, ...ALL.slice(1)]);
    page.host.scale.update((before) => scale ?? before);
    await page.drawn();
  }

  it('marks the brew as a favourite and as the best, and takes that back', async () => {
    const keys = () => [...page.all<HTMLButtonElement>('.marks button')];
    const shown = () =>
      keys().map(
        (key) =>
          `${key.textContent.trim()} ${key.ariaPressed} ${key.querySelector<HTMLIonIconElement>('ion-icon').name}`,
      );
    expect(shown()).toEqual([
      'Favorit false heart-outline',
      'Beste Brühung false trophy-outline',
    ]);

    keys().forEach((key) => key.click());
    page.host.marks.set({ favourite: true, best: true });
    await page.drawn();
    expect(shown()).toEqual([
      'Favorit true heart',
      'Beste Brühung true trophy',
    ]);
    keys()[1].click();

    expect(page.host.told).toEqual([
      { do: 'mark', as: 'favourite', isOn: true },
      { do: 'mark', as: 'best', isOn: true },
      { do: 'mark', as: 'best', isOn: false },
    ]);
  });

  it('has no key for the best brew where nobody wants to mark that', async () => {
    page.host.hasBest.set(false);
    await page.drawn();

    expect(page.all('.marks button').length).toBe(1);
  });

  it('has the stars in the line of its heading, and below that a box for each other field', () => {
    const [heading, last] = [page.find('h2'), stars().at(-1)].map((part) =>
      page.place(part),
    );
    expect(page.find('h2').textContent.trim()).toBe('Bewertung');
    expect(page.find<HTMLIonIconElement>('h2 ion-icon').name).toBe(
      'document-text-outline',
    );
    expect(last.top).toBeLessThan(heading.bottom);
    expect(last.bottom).toBeGreaterThan(heading.top);
    // The last star itself is at the edge of the boxes, its touch goes beyond.
    expect(last.to).toBe(346 + 9);

    const boxes = page.all('app-cell').map((box) => page.place(box));
    const [note, type, concentration] = boxes;
    expect([note.from, note.to]).toEqual([12, 346]);
    expect([type.top, concentration.top]).toEqual([
      note.bottom + 8,
      note.bottom + 8,
    ]);
    const photos = page.place('photo-add');
    expect([photos.from, photos.to, photos.top]).toEqual([
      12,
      346,
      type.bottom + 8,
    ]);
    expect(page.place('app-rating-card').bottom).toBe(photos.bottom + 13);
  });

  it('keeps its fields in the order of the user, whatever that is', async () => {
    page.host.views.set([PHOTOS, COFFEE_TYPE, RATING, NOTE]);
    await page.drawn();

    const tops = ['photo-add', 'app-cell', 'app-cell:has(textarea)'].map(
      (part) => page.place(part).top,
    );
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
    expect(page.place(stars()[0]).top).toBeLessThan(tops[0]);
  });

  describe('in stars', () => {
    it('tells the star that was tapped, and that the rating is left out with the next tap on it', async () => {
      expect(given().length).toBe(1);
      stars()[2].click();
      expect(said.calls.mostRecent().args[0]).toBe('3 von 5');
      await show({ ...RATING, text: '3', number: 3 });
      stars()[2].click();

      expect(told()).toEqual([
        { do: 'enter', field: 'rating', text: '3' },
        { do: 'enter', field: 'rating', text: '-1' },
      ]);
      expect(said.calls.mostRecent().args[0]).toBe('Nicht bewertet');
    });

    it('gives halves where the settings do', async () => {
      await show(RATING, { max: 5, step: 0.5 });
      stars()[3].click();

      expect(told()).toEqual([{ do: 'enter', field: 'rating', text: '3,5' }]);
    });

    it('says that a rating was left out, and nothing where nobody was asked', async () => {
      await show(missing(RATING));
      expect(given()).toEqual([]);
      expect(page.all('.left-out')).toEqual([]);

      await show(LEFT_OUT);
      expect(given()).toEqual([]);
      const words = page.find('.left-out');
      expect(words.textContent.trim()).toBe('Nicht bewertet');
      const group = page.find('[role="radiogroup"]');
      expect(group.getAttribute('aria-describedby')).toBe(words.id);
      expect(group.ariaLabel).toBe('Bewertung');
    });
  });

  describe('in points', () => {
    const HUNDRED: RatingScale = { max: 100, step: 1 };

    it('steps up to the top of the scale, which it says beside the number', async () => {
      await show({ ...RATING, text: '87', number: 87 }, HUNDRED);

      expect(stars()).toEqual([]);
      expect(points().value).toBe('87');
      expect(page.find('.unit').textContent).toBe('von 100');
      page.all('app-stepper button').at(-1).click();
      expect(told()).toEqual([{ do: 'enter', field: 'rating', text: '88' }]);
      expect(said.calls.mostRecent().args[0]).toBe('Bewertung 88 von 100');
    });

    it('begins in the middle, and leaves the rating out with 0 or below the lowest', async () => {
      await show(missing(RATING), HUNDRED);
      expect(points().placeholder).toBe('–');
      page.all('app-stepper button').at(-1).click();

      await show({ ...RATING, text: '1', number: 1 });
      page.find('app-stepper button').click();
      points().value = '0';
      points().dispatchEvent(new Event('change'));

      expect(told().map((one) => 'text' in one && one.text)).toEqual([
        '50',
        '-1',
        '-1',
      ]);
      await show(LEFT_OUT);
      expect(page.find('.left-out').textContent.trim()).toBe('Nicht bewertet');
    });

    it('shows a rating above a scale that was lowered since as it is, and stays while that is stepped', async () => {
      await show({ ...RATING, text: '6', number: 6 });
      expect(points().value).toBe('6');
      expect(page.find('.unit').textContent).toBe('von 5');

      await show({ ...RATING, text: '5', number: 5 });
      expect(points().value).toBe('5');

      // Another brew begins with stars again.
      page.host.photos.set(ownerOf('another'));
      await show(missing(RATING));
      expect(stars().length).toBe(5);
    });
  });

  it('shows and says a rating between two steps as it is stored', async () => {
    page.host.scale.set({ max: 10, step: 1 });
    await show({ ...RATING, text: '4,25', number: 4.25 });

    expect(points().value).toBe('4,25');
    expect(points().getAttribute('aria-valuetext') ?? '').not.toBe('4');
    for (const name of names().filter((one) => one.includes('erhöhen'))) {
      expect(name).toMatch(/4[.,]25/);
    }
  });

  it('names the notes where nobody is asked for a rating, in a line as high as in other cards', async () => {
    page.host.title.set('BREW_DATA_NOTES');
    page.host.views.set([NOTE]);
    await page.drawn();

    expect(page.find('h2').textContent.trim()).toBe('Notizen');
    expect(page.all('app-star-rating, app-stepper')).toEqual([]);
    expect(page.place('.marks').top).toBe(page.place('h2').bottom);
    expect(page.place('app-cell').top).toBe(page.place('.marks').bottom + 6);
  });

  it('tells of a photo that comes or goes, and holds the brew back as one is tapped', async () => {
    expect(names().slice(-2)).toEqual([
      'Foto 1 von 1, Titelbild, öffnen',
      'Foto hinzufügen',
    ]);
    images.pickPhotos.and.resolveTo(['b.jpg']);
    tap(page.find('.page'), 'Foto hinzufügen');
    expect(told()).toEqual([{ do: 'notYet' }]);
    await page.drawn();
    await page.drawn();

    expect(told()).toEqual([{ do: 'notYet' }, { do: 'photos' }]);
    expect(page.host.photos().attachments).toEqual(['a.jpg', 'b.jpg']);

    // A tap into a box is none on the photos.
    page.find('textarea').click();
    expect(told().length).toBe(2);
  });

  it('titles a photo with the bean of the brew', async () => {
    tap(page.find('.page'), 'Foto 1 von 1, Titelbild, öffnen');
    await page.drawn();

    expect(images.openPhoto).toHaveBeenCalledWith(['a.jpg'], 0, 'Kiambu AA');
  });

  it('draws the photos of another brew anew, so that no "Undo" of the one before comes to them', async () => {
    const before = page.find('photo-add');

    page.host.photos.update((owner) => owner);
    page.host.views.set([...ALL]);
    await page.drawn();
    expect(page.find('photo-add')).toBe(before);

    page.host.photos.set(ownerOf('another'));
    await page.drawn();
    expect(page.find('photo-add')).not.toBe(before);
  });

  for (const [width, textSize] of [
    [288, 100],
    [328, 100],
    [358, 150],
    [288, 200],
  ] as const) {
    it(`takes its stars below the heading where a line has no room for both (${width} at ${textSize} %)`, async () => {
      await page.resize(width, textSize);

      const heading = page.place('h2');
      const [first, last] = [stars()[0], stars().at(-1)].map((star) =>
        page.place(star),
      );
      expect(first.top).toBeGreaterThanOrEqual(heading.bottom);
      expect(first.from).toBe(12 - 9);
      expect(last.top).toBe(first.top);
      expect(last.to).toBeLessThanOrEqual(width);
    });
  }

  it('fits the keys of the points as well', async () => {
    await show({ ...RATING, text: '100', number: 100 }, { max: 100, step: 1 });
    for (const [width, textSize] of [
      [358, 100],
      [288, 100],
      [288, 200],
    ] as const) {
      await page.resize(width, textSize);
      const { from, to } = page.place('app-stepper');
      expect(from).toBeGreaterThanOrEqual(12);
      expect(to).toBeLessThanOrEqual(width - 12);
    }
  });
});
