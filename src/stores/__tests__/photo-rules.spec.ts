import {
  isFileReferenced,
  photoAlt,
  photoLoaded,
  photoStep,
  photoTitle,
  withCover,
  withNewCover,
  withoutPhoto,
  withPhotoAt,
} from '../photo-rules';

describe('photo rules', () => {
  const photos: readonly string[] = ['a.jpg', 'b.jpg', 'c.jpg'];

  describe('adding photos as the cover photo', () => {
    it('puts the new photos first, the first of them as the cover photo, and keeps the others behind them', () => {
      expect(withNewCover(photos, ['n.jpg', 'm.jpg'])).toEqual([
        'n.jpg',
        'm.jpg',
        'a.jpg',
        'b.jpg',
        'c.jpg',
      ]);
    });

    it('makes the first photo of an entry without photos its cover photo', () => {
      expect(withNewCover([], ['n.jpg'])).toEqual(['n.jpg']);
    });

    it('lists a photo that is there already only once', () => {
      expect(withNewCover(photos, ['b.jpg'])).toEqual([
        'b.jpg',
        'a.jpg',
        'c.jpg',
      ]);
    });
  });

  describe('making a photo the cover photo', () => {
    it('puts it first and keeps the order of the others', () => {
      expect(withCover(photos, 1)).toEqual(['b.jpg', 'a.jpg', 'c.jpg']);
      expect(withCover(photos, 2)).toEqual(['c.jpg', 'a.jpg', 'b.jpg']);
    });

    it('leaves the photos as they are for the cover photo itself', () => {
      expect(withCover(photos, 0)).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
    });

    it('leaves the photos as they are for a photo that is not there', () => {
      expect(withCover(photos, 3)).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
      expect(withCover(photos, -1)).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
    });

    it('returns a new list', () => {
      expect(withCover(photos, 1)).not.toBe(photos);
      expect(photos).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
    });
  });

  describe('taking a photo off', () => {
    it('removes only that photo', () => {
      expect(withoutPhoto(photos, 0)).toEqual(['b.jpg', 'c.jpg']);
      expect(withoutPhoto(photos, 2)).toEqual(['a.jpg', 'b.jpg']);
      expect(photos).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
    });

    it('removes nothing for a photo that is not there', () => {
      expect(withoutPhoto(photos, 5)).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
    });
  });

  describe('putting a photo back', () => {
    it('puts it where it was', () => {
      expect(withPhotoAt(['b.jpg', 'c.jpg'], 0, 'a.jpg')).toEqual(photos);
      expect(withPhotoAt(['a.jpg', 'c.jpg'], 1, 'b.jpg')).toEqual(photos);
    });

    it('puts it last when the list has become shorter', () => {
      expect(withPhotoAt(['a.jpg'], 2, 'c.jpg')).toEqual(['a.jpg', 'c.jpg']);
    });

    it('puts it first for a place before the first', () => {
      expect(withPhotoAt(['b.jpg'], -1, 'a.jpg')).toEqual(['a.jpg', 'b.jpg']);
    });
  });

  describe('whether a stored entry refers to a file', () => {
    const stored = new Map<string, unknown[]>([
      ['BEANS', [{ attachments: ['photo_bean.jpg'], archived: true }]],
      ['BREWS', [null, { attachments: ['/photo_brew.jpg'] }]],
      ['MILL', [{ attachments: ['Cloud/photo_mill.jpg'] }]],
    ]);

    it('finds a photo of any entry, archived ones too', () => {
      expect(isFileReferenced('photo_bean.jpg', stored)).toBeTrue();
      expect(isFileReferenced('photo_brew.jpg', stored)).toBeTrue();
    });

    it('finds a photo named with or without a leading slash or Cloud/', () => {
      expect(isFileReferenced('/photo_bean.jpg', stored)).toBeTrue();
      expect(isFileReferenced('photo_mill.jpg', stored)).toBeTrue();
      expect(isFileReferenced('/Cloud/photo_mill.jpg', stored)).toBeTrue();
    });

    it('finds no photo that no entry shows', () => {
      expect(isFileReferenced('photo_new.jpg', stored)).toBeFalse();
      expect(isFileReferenced('photo_new.jpg', new Map())).toBeFalse();
    });
  });
  describe('moving through the photos of a gallery', () => {
    it('goes to the next and the previous photo', () => {
      expect(photoStep(1, 3, 1)).toBe(2);
      expect(photoStep(1, 3, -1)).toBe(0);
    });

    it('stays at the first and the last photo instead of going round', () => {
      expect(photoStep(0, 3, -1)).toBe(0);
      expect(photoStep(2, 3, 1)).toBe(2);
    });

    it('stays at the first place without photos', () => {
      expect(photoStep(0, 0, 1)).toBe(0);
    });
  });

  describe('which photos of a gallery are loaded', () => {
    it('loads the photo shown and its neighbours only', () => {
      expect([0, 1, 2, 3, 4].filter((at) => photoLoaded(at, 2))).toEqual([
        1, 2, 3,
      ]);
      expect([0, 1, 2].filter((at) => photoLoaded(at, 0))).toEqual([0, 1]);
    });
  });

  describe('the name of a photo for screen readers', () => {
    it('names the entry and the place of the photo', () => {
      expect(photoAlt('Kiambu AA', 1, 3, false)).toEqual({
        key: 'PHOTO_ALT',
        params: { name: 'Kiambu AA', index: 2, count: 3 },
      });
    });

    it('says when the file of the photo is missing', () => {
      expect(photoAlt('Kiambu AA', 0, 3, true).key).toBe('PHOTO_ALT_MISSING');
    });

    it('names only the place without a name of the entry', () => {
      expect(photoAlt('', 0, 2, false)).toEqual({
        key: 'PHOTO_OF',
        params: { name: '', index: 1, count: 2 },
      });
      expect(photoAlt(' ', 0, 2, true).key).toBe('PHOTO_OF_MISSING');
    });
  });

  describe('the title of a gallery', () => {
    it('is the name of the entry', () => {
      expect(photoTitle({ name: ' Kiambu AA ' })).toBe('Kiambu AA');
    });

    it('is the name of the bean of a brew', () => {
      expect(photoTitle({ getBean: () => ({ name: 'Kiambu AA' }) })).toBe(
        'Kiambu AA',
      );
    });

    it('is empty when the entry has no name, or the bean of a brew is gone', () => {
      expect(photoTitle({})).toBe('');
      expect(photoTitle({ config: { uuid: '' }, attachments: [] })).toBe('');
      expect(photoTitle({ getBean: () => undefined })).toBe('');
    });
  });
});
