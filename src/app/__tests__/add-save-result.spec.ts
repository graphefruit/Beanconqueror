import { StorageClass } from '../../classes/storageClass';
import { BrewBrewingPreparationDeviceComponent } from '../../components/brews/brew-brewing-preparation-device/brew-brewing-preparation-device.component';

type Methods = Record<string, (..._arguments: unknown[]) => Promise<unknown>>;

/**
 * What follows adding an entry happens only when the entry was stored: an
 * entry that could not be saved is not in the collection.
 */
describe('Adding an entry outside the forms', () => {
  let saved: boolean;
  let storage: {
    addAndConfirm: jasmine.Spy;
    applyChanges: jasmine.Spy;
    update: jasmine.Spy;
    getAllEntries: () => unknown[];
  };
  let uiAlert: Record<string, jasmine.Spy>;

  const create = (component: { prototype: object }, parts: object): Methods =>
    Object.assign(Object.create(component.prototype) as Methods, parts);

  beforeEach(() => {
    saved = false;
    storage = {
      addAndConfirm: jasmine
        .createSpy('addAndConfirm')
        .and.callFake((_entry: { config: { uuid: string } }) => {
          const entry = StorageClass.cloneData(_entry);
          entry.config.uuid = 'added';
          return Promise.resolve({ entry, saved });
        }),
      applyChanges: jasmine
        .createSpy('applyChanges')
        .and.callFake(() => Promise.resolve({ saved, added: [] })),
      update: jasmine.createSpy('update').and.resolveTo(true),
      getAllEntries: () => [],
    };
    uiAlert = jasmine.createSpyObj('UIAlert', [
      'showMessage',
      'showConfirm',
      'showLoadingSpinner',
      'hideLoadingSpinner',
    ]);
    uiAlert.showMessage.and.resolveTo();
    uiAlert.showConfirm.and.resolveTo('YES');
  });

  describe('a bean named by an imported shot', () => {
    let brew: { bean: string };

    // "Add" in the sheet of the import: the bean is chosen only once stored.
    const importShot = async () => {
      brew = { bean: 'chosen-before' };
      const component = create(BrewBrewingPreparationDeviceComponent, {
        uiBeanStorage: storage,
        uiAlert,
        uiLog: { error: () => undefined },
      });
      const added = await (
        component as unknown as {
          addImportedBean: (name: string) => Promise<string | undefined>;
        }
      ).addImportedBean('New bean');
      brew.bean = added ?? brew.bean;
    };

    it('is chosen for the brew when it was stored', async () => {
      saved = true;

      await importShot();

      expect(storage.addAndConfirm.calls.mostRecent().args[0].name).toBe(
        'New bean',
      );
      expect(brew.bean).toBe('added');
    });

    it('is not chosen for the brew when it was not stored', async () => {
      await importShot();

      expect(brew.bean).toBe('chosen-before');
      expect(uiAlert.hideLoadingSpinner).toHaveBeenCalledTimes(1);
    });
  });
});
