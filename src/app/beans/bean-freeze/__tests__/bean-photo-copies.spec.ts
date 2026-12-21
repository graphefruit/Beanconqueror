import { TestBed } from '@angular/core/testing';

import { ThumbnailService } from '../../../../services/thumbnail/thumbnail.service';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UILog } from '../../../../services/uiLog';
import { BeanPhotoCopies } from '../bean-photo-copies';

/** A PNG of one pixel: small enough to be copied as it is. */
const PIXEL =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('BeanPhotoCopies', () => {
  let files: Record<string, jasmine.Spy>;
  let error: jasmine.Spy;
  let copies: BeanPhotoCopies;
  let written: string[];
  let deleteThumbnail: jasmine.Spy;

  beforeEach(() => {
    written = [];
    files = jasmine.createSpyObj('UIFileHelper', [
      'readInternalFileAsBase64',
      'generateInternalPath',
      'writeInternalFileFromBase64',
      'deleteInternalFile',
    ]);
    files.readInternalFileAsBase64.and.callFake((path: string) =>
      path === 'gone.jpg'
        ? Promise.reject(new Error('not found'))
        : Promise.resolve(PIXEL),
    );
    let next = 0;
    files.generateInternalPath.and.callFake(() =>
      Promise.resolve(`copy${++next}.jpg`),
    );
    files.writeInternalFileFromBase64.and.callFake((_data, path) => {
      written.push(path);
      return Promise.resolve({ path, fullpath: path });
    });
    files.deleteInternalFile.and.resolveTo();
    error = jasmine.createSpy('error');
    deleteThumbnail = jasmine.createSpy('deleteThumbnail').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        { provide: UIFileHelper, useValue: files },
        { provide: UILog, useValue: { error } },
        { provide: ThumbnailService, useValue: { deleteThumbnail } },
      ],
    });
    copies = TestBed.inject(BeanPhotoCopies);
  });

  it('gives each portion files of its own and reads each photo once', async () => {
    const result = await copies.copies(['a.jpg', 'b.jpg'], 2);

    expect(result).toEqual([
      ['copy1.jpg', 'copy2.jpg'],
      ['copy3.jpg', 'copy4.jpg'],
    ]);
    expect(files.readInternalFileAsBase64).toHaveBeenCalledTimes(2);
  });

  it('leaves out a photo that cannot be read', async () => {
    const result = await copies.copies(['gone.jpg', 'a.jpg'], 1);

    expect(result).toEqual([['copy1.jpg']]);
    expect(error).toHaveBeenCalled();
  });

  it('deletes what it wrote and throws when a copy cannot be written', async () => {
    files.writeInternalFileFromBase64.and.callFake((_data, path) => {
      if (path === 'copy3.jpg') {
        return Promise.reject(new Error('full'));
      }
      written.push(path);
      return Promise.resolve({ path, fullpath: path });
    });

    await expectAsync(copies.copies(['a.jpg'], 4)).toBeRejected();

    expect(files.deleteInternalFile.calls.allArgs()).toEqual([
      ['copy1.jpg'],
      ['copy2.jpg'],
    ]);
    expect(deleteThumbnail.calls.allArgs()).toEqual([
      ['copy1.jpg'],
      ['copy2.jpg'],
    ]);
  });

  it('only logs a copy that cannot be deleted and goes on', async () => {
    files.deleteInternalFile.and.callFake((path: string) =>
      path === 'x.jpg' ? Promise.reject(new Error('busy')) : Promise.resolve(),
    );

    await copies.remove(['x.jpg', 'y.jpg']);

    expect(files.deleteInternalFile).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalledTimes(1);
    // Only the photo that is gone loses its thumbnail.
    expect(deleteThumbnail.calls.allArgs()).toEqual([['y.jpg']]);
  });
});
