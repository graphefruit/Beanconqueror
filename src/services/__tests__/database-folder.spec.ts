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
  let exists: jasmine.Spy;
  let folder: DatabaseFolder;

  beforeEach(() => {
    write = jasmine.createSpy('write').and.resolveTo();
    remove = jasmine.createSpy('remove').and.resolveTo();
    exists = jasmine.createSpy('exists').and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: UIFileHelper,
          useValue: {
            replaceInternalFileFromText: write,
            deleteInternalFile: remove,
            fileExists: exists,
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

  describe('of the databases', () => {
    /** The path stays inside the folder with the files of the app for the plugin. */
    const DATABASES =
      'file:///data/user/0/com.beanconqueror.app/files/../app_webview/Default/IndexedDB';
    const SET_ASIDE = `${DATABASES}-old`;
    let getUri: jasmine.Spy;
    /** What the plugin did, in order. */
    let done: string[];
    let failing: string | undefined;

    beforeEach(() => {
      done = [];
      failing = undefined;
      const run = (_step: string) => {
        done.push(_step);
        return _step === failing
          ? Promise.reject(new Error('not allowed'))
          : Promise.resolve();
      };
      getUri = spyOn(FilesystemWeb.prototype, 'getUri').and.resolveTo({
        uri: 'file:///data/user/0/com.beanconqueror.app/files/',
      });
      spyOn(FilesystemWeb.prototype, 'rmdir').and.callFake(
        ({ path, recursive }) => run(`delete ${path} ${recursive}`),
      );
      spyOn(FilesystemWeb.prototype, 'rename').and.callFake(({ from, to }) =>
        run(`rename ${from} ${to}`),
      );
    });

    it('sets them aside in place of an earlier one', async () => {
      await folder.setAside();

      expect(getUri).toHaveBeenCalledWith({
        directory: Directory.Data,
        path: '',
      });
      expect(done).toEqual([
        `delete ${SET_ASIDE} true`,
        `rename ${DATABASES} ${SET_ASIDE}`,
      ]);
    });

    it('finds them also when the path of the app ends without a slash', async () => {
      getUri.and.resolveTo({
        uri: 'file:///data/user/0/com.beanconqueror.app/files',
      });

      await folder.deleteSetAside();

      expect(done).toEqual([`delete ${SET_ASIDE} true`]);
    });

    it('sets them aside also when there is no earlier one to delete', async () => {
      failing = `delete ${SET_ASIDE} true`;

      await expectAsync(folder.setAside()).toBeResolved();

      expect(done.at(-1)).toBe(`rename ${DATABASES} ${SET_ASIDE}`);
    });

    it('says so when they cannot be set aside', async () => {
      failing = `rename ${DATABASES} ${SET_ASIDE}`;

      await expectAsync(folder.setAside()).toBeRejectedWithError('not allowed');
    });

    it('puts them back in place of the new ones', async () => {
      await folder.putBack();

      expect(done).toEqual([
        `delete ${DATABASES} true`,
        `rename ${SET_ASIDE} ${DATABASES}`,
      ]);
    });

    it('leaves the ones there alone when none were set aside', async () => {
      exists.and.resolveTo(false);

      await folder.putBack();

      expect(exists).toHaveBeenCalledOnceWith({ path: SET_ASIDE });
      expect(done).toEqual([]);
    });
  });
});
