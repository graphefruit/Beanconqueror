import { TestBed } from '@angular/core/testing';

import { Directory } from '@capacitor/filesystem';
// The plugin object is a proxy that cannot be spied on; the web
// implementation behind it can.
import { FilesystemWeb } from '@capacitor/filesystem/dist/esm/web';

import { DatabaseFolder } from '../database-folder';
import { UIFileHelper } from '../uiFileHelper';

describe('DatabaseFolder', () => {
  let write: jasmine.Spy;
  let remove: jasmine.Spy;
  let folder: DatabaseFolder;

  beforeEach(() => {
    write = jasmine.createSpy('write').and.resolveTo();
    remove = jasmine.createSpy('remove').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: UIFileHelper,
          useValue: {
            replaceInternalFileFromText: write,
            deleteInternalFile: remove,
          },
        },
      ],
    });
    folder = TestBed.inject(DatabaseFolder);
  });

  it('finds free storage when a file can be written, and leaves none behind', async () => {
    expect(await folder.isStorageFree()).toBeTrue();

    const [text, name] = write.calls.mostRecent().args as [string, string];
    expect(text.length).toBe(1_000_000);
    expect(remove).toHaveBeenCalledOnceWith(name);
  });

  it('finds none when the file cannot be written', async () => {
    write.and.rejectWith(new Error('no space left'));

    expect(await folder.isStorageFree()).toBeFalse();
  });

  for (const uri of [
    'file:///data/user/0/com.beanconqueror.app/files/',
    'file:///data/user/0/com.beanconqueror.app/files',
  ]) {
    it(`deletes the databases beside the files of the app at ${uri}`, async () => {
      const getUri = spyOn(FilesystemWeb.prototype, 'getUri').and.resolveTo({
        uri,
      });
      const rmdir = spyOn(FilesystemWeb.prototype, 'rmdir').and.resolveTo();

      await folder.delete();

      expect(getUri).toHaveBeenCalledOnceWith({
        directory: Directory.Data,
        path: '',
      });
      expect(rmdir).toHaveBeenCalledOnceWith({
        path: 'file:///data/user/0/com.beanconqueror.app/app_webview/Default/IndexedDB',
        recursive: true,
      });
    });
  }

  it('says so when they cannot be deleted', async () => {
    spyOn(FilesystemWeb.prototype, 'getUri').and.resolveTo({
      uri: 'file:///data/files',
    });
    spyOn(FilesystemWeb.prototype, 'rmdir').and.rejectWith(
      new Error('not allowed'),
    );

    await expectAsync(folder.delete()).toBeRejectedWithError('not allowed');
  });
});
