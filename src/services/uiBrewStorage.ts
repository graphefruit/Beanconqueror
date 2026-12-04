import { inject, Injector, Service } from '@angular/core';

import { Brew } from '../classes/brew/brew';
import { StorageClass } from '../classes/storageClass';
import { IMill } from '../interfaces/mill/iMill';
import { burrForSave, burrUses } from '../stores/mills/burr-rules';
import { UIMillStorage } from './uiMillStorage';

@Service()
export class UIBrewStorage extends StorageClass {
  /**
   * Singelton instance
   */
  public static instance: UIBrewStorage;

  private brews: Array<Brew> = [];
  // Looked up when a brew is saved: grinders are read by then, and screens
  // that only read brews need no grinder storage.
  private readonly injector = inject(Injector);
  // Burr uses per grinder until the brews change: a batch of new brews,
  // e.g. an import, reads all brews once instead of once per brew. Keyed by
  // the burrs the grinder had when it was read; a change of its burrs alone
  // does not empty it, so it only serves the installed burrs of a save.
  private burrUsesByMill = new Map<string, ReturnType<typeof burrUses>>();

  public static getInstance(): UIBrewStorage {
    if (UIBrewStorage.instance) {
      return UIBrewStorage.instance;
    }

    return undefined;
  }

  constructor() {
    super('BREWS');

    if (UIBrewStorage.instance === undefined) {
      UIBrewStorage.instance = this;
    }
    super.attachOnEvent().subscribe((data) => {
      this.brews = [];
      this.burrUsesByMill.clear();
    });
  }

  public getAllEntries(): Array<Brew> {
    if (this.brews.length <= 0) {
      const brewEntries: Array<any> = super.getAllEntries();
      for (const brew of brewEntries) {
        const brewObj: Brew = new Brew();
        brewObj.initializeByObject(brew);
        this.brews.push(brewObj);
      }
      // Newest first, as the Home tab used to leave this shared list after
      // sorting it in place: lists that sort a copy by another field keep
      // this order among equal values. The sort is stable.
      this.brews.sort((a, b) =>
        a.config?.unix_timestamp < b.config?.unix_timestamp
          ? 1
          : a.config?.unix_timestamp > b.config?.unix_timestamp
            ? -1
            : 0,
      );
    }
    return this.brews;
  }

  public getEntryByUUID(_uuid: string): Brew {
    const brewEntries: Array<any> = super.getAllEntries();
    const brewEntry = brewEntries.find((e) => e.config.uuid === _uuid);
    if (brewEntry) {
      const brewObj: Brew = new Brew();
      brewObj.initializeByObject(brewEntry);
      return brewObj;
    }
    return null;
  }

  public async initializeStorage() {
    this.brews = [];
    this.burrUsesByMill.clear();
    await super.__initializeStorage();
  }
  /**
   * Every brew is saved through here, from the brew form, repeating,
   * Barista mode, imports and GaggiMate alike: the one place its burrs are
   * set (`burrForSave`).
   */
  protected prepareEntryForStorage(_entry: Brew, _stored?: unknown): Brew {
    _entry.fixDataTypes();
    const entry: Brew = StorageClass.cloneData(_entry);
    const mill = this.millOf(entry.mill);
    const burr = burrForSave(mill, entry, _stored, () => this.usesOf(mill));
    if (burr === undefined) {
      delete entry.mill_burr;
    } else {
      entry.mill_burr = burr;
    }
    return entry;
  }

  private usesOf(mill: IMill): ReturnType<typeof burrUses> {
    let uses = this.burrUsesByMill.get(mill.config.uuid);
    if (!uses) {
      uses = burrUses(this.getRawEntries(), mill);
      this.burrUsesByMill.set(mill.config.uuid, uses);
    }
    return uses;
  }

  private millOf(uuid: unknown): IMill | undefined {
    return typeof uuid === 'string' && uuid !== ''
      ? (this.injector.get(UIMillStorage).getByUUID(uuid) as IMill | undefined)
      : undefined;
  }
}
