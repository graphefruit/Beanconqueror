import {
  isFileReferenced,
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
});
