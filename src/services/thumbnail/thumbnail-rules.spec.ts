import { thumbnailCachePath, thumbnailFolder } from './thumbnail-rules';

describe('thumbnail-rules', () => {
  const version = { mtime: 1700000000123, size: 2048 };

  describe('thumbnailFolder', () => {
    it('names the cache folder after the whole photo path', () => {
      expect(thumbnailFolder('photo_123.jpg')).toBe('thumbnails/photo_123.jpg');
      expect(thumbnailFolder('/beans/img_1.png')).toBe(
        'thumbnails/beans/img_1.png',
      );
      expect(thumbnailFolder('folder/noext')).toBe('thumbnails/folder/noext');
    });

    it('keeps photos that differ only in their extension apart', () => {
      expect(thumbnailFolder('photo.png')).not.toBe(
        thumbnailFolder('photo.jpg'),
      );
    });

    it('returns undefined for empty paths, URLs and traversal', () => {
      expect(thumbnailFolder('')).toBeUndefined();
      expect(thumbnailFolder('   ')).toBeUndefined();
      expect(thumbnailFolder('/')).toBeUndefined();
      expect(thumbnailFolder('https://example.com/a.jpg')).toBeUndefined();
      expect(thumbnailFolder('http://example.com/a.jpg')).toBeUndefined();
      expect(thumbnailFolder('data:image/jpeg;base64,abc')).toBeUndefined();
      expect(thumbnailFolder('blob:https://app/123')).toBeUndefined();
      expect(thumbnailFolder('../secret.jpg')).toBeUndefined();
      expect(thumbnailFolder('beans/../../secret.jpg')).toBeUndefined();
    });

    it('leaves absolute file URIs of early iOS versions to the original', () => {
      expect(
        thumbnailFolder('file:///var/mobile/Containers/Data/photo.jpg'),
      ).toBeUndefined();
    });
  });

  describe('thumbnailCachePath', () => {
    it('names the thumbnail after the version of the original', () => {
      expect(thumbnailCachePath('photo.jpg', version)).toBe(
        'thumbnails/photo.jpg/0-1700000000123-2048.jpg',
      );
      expect(
        thumbnailCachePath('photo.jpg', { ...version, ctime: 1699.6 }),
      ).toBe('thumbnails/photo.jpg/1700-1700000000123-2048.jpg');
    });

    it('changes when an import replaces the photo under the same name', () => {
      const before = thumbnailCachePath('photo1.jpg', version);
      expect(
        thumbnailCachePath('photo1.jpg', {
          ...version,
          mtime: version.mtime + 1,
        }),
      ).not.toBe(before);
      expect(
        thumbnailCachePath('photo1.jpg', {
          ...version,
          size: version.size + 1,
        }),
      ).not.toBe(before);
    });

    it('has none where the folder has none', () => {
      expect(thumbnailCachePath('file:///a.jpg', version)).toBeUndefined();
    });
  });
});
