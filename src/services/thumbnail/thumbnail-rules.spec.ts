import {
  THUMBNAIL_MAX_EDGE_PX,
  thumbnailCachePath,
  thumbnailDimensions,
} from './thumbnail-rules';

describe('thumbnail-rules', () => {
  describe('thumbnailCachePath', () => {
    it('maps internal photo paths into the thumbnails cache folder with .jpg extension', () => {
      expect(thumbnailCachePath('photo_123.jpg')).toBe(
        'thumbnails/photo_123.jpg',
      );
      expect(thumbnailCachePath('/beans/img_1.png')).toBe(
        'thumbnails/beans/img_1.jpg',
      );
      expect(thumbnailCachePath('folder/noext')).toBe(
        'thumbnails/folder/noext.jpg',
      );
    });

    it('returns undefined for empty, external or traversal paths', () => {
      expect(thumbnailCachePath('')).toBeUndefined();
      expect(thumbnailCachePath('   ')).toBeUndefined();
      expect(thumbnailCachePath('/')).toBeUndefined();
      expect(thumbnailCachePath('https://example.com/a.jpg')).toBeUndefined();
      expect(thumbnailCachePath('http://example.com/a.jpg')).toBeUndefined();
      expect(thumbnailCachePath('data:image/jpeg;base64,abc')).toBeUndefined();
      expect(thumbnailCachePath('blob:https://app/123')).toBeUndefined();
      expect(thumbnailCachePath('../secret.jpg')).toBeUndefined();
    });
  });

  describe('thumbnailDimensions', () => {
    it('scales landscape and portrait camera photos down to maxEdge', () => {
      expect(thumbnailDimensions(4032, 3024)).toEqual({
        width: THUMBNAIL_MAX_EDGE_PX,
        height: 192,
      });
      expect(thumbnailDimensions(3024, 4032)).toEqual({
        width: 192,
        height: THUMBNAIL_MAX_EDGE_PX,
      });
    });

    it('never upscales images already smaller than maxEdge', () => {
      expect(thumbnailDimensions(120, 80)).toEqual({ width: 120, height: 80 });
      expect(thumbnailDimensions(256, 256)).toEqual({
        width: 256,
        height: 256,
      });
    });

    it('returns zero for non-positive dimensions', () => {
      expect(thumbnailDimensions(0, 100)).toEqual({ width: 0, height: 0 });
      expect(thumbnailDimensions(100, -5)).toEqual({ width: 0, height: 0 });
    });
  });
});
