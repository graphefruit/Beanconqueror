import { failBlobReads } from '../../test-utils/fail-blob-reads';
import { readAsDataUrl } from '../readAsDataUrl';

describe('readAsDataUrl', () => {
  it('resolves the content as a data URL', async () => {
    const dataUrl = await readAsDataUrl(
      new Blob(['Beanconqueror'], { type: 'text/plain' }),
    );
    expect(dataUrl).toBe(`data:text/plain;base64,${btoa('Beanconqueror')}`);
  });

  it('rejects when the blob cannot be read', async () => {
    failBlobReads();
    await expectAsync(readAsDataUrl(new Blob(['x']))).toBeRejected();
  });

  it('rejects with an error of its own when the reader gives none', async () => {
    spyOn(FileReader.prototype, 'readAsDataURL').and.callFake(function (
      this: FileReader,
    ) {
      this.dispatchEvent(new ProgressEvent('loadend'));
    });
    await expectAsync(readAsDataUrl(new Blob(['x']))).toBeRejectedWithError(
      'The data could not be read',
    );
  });
});
