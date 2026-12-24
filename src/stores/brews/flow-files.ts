import { inject, Service } from '@angular/core';

import { Platform } from '@ionic/angular';

import type { BrewFlow } from '../../classes/brew/brewFlow';
import { UIFileHelper } from '../../services/uiFileHelper';
import { UILog } from '../../services/uiLog';

/**
 * What became of an entry that was to be stored with another graph. After
 * `notReplaced` it has its former graph, and what `takeBack` gave it; after
 * `notWritten` and `notStored` entry and graph are as they were.
 */
export type GraphReplacement =
  'replaced' | 'notWritten' | 'notStored' | 'notReplaced';

/**
 * The files of recorded graphs. An entry names the path of its graph; in the
 * browser, which has no files, it gets an empty one.
 */
@Service()
export class FlowFiles {
  private readonly files = inject(UIFileHelper);
  private readonly platform = inject(Platform);
  private readonly uiLog = inject(UILog);
  /** Ends once no graph is moved any more; never rejects. */
  private moving: Promise<unknown> = Promise.resolve();

  /**
   * Rejects when there is no graph at `path`, or a broken one. It waits for a
   * running replacement: the views of an entry read its graph again as soon as
   * the entry is stored, before the new one has taken its place.
   */
  public async read(path: string): Promise<BrewFlow> {
    await this.moving;
    try {
      return await this.readFile(path);
    } catch (error) {
      if (!(await this.inTurn(() => this.settle(path)))) {
        throw error;
      }
      return this.readFile(path);
    }
  }

  /**
   * Writes a graph whole and resolves the path its entry is to name. Rejects
   * when it cannot be written.
   */
  public async write(path: string, flow: BrewFlow): Promise<string> {
    if (!this.hasFiles()) {
      return '';
    }
    await this.files.replaceInternalFileFromText(JSON.stringify(flow), path);
    return path;
  }

  /**
   * Stores an entry with `flow` as its graph at `path`; `store` gets the path
   * the entry is to name. A graph that is there already stays until the entry
   * is stored: the new one is written beside it and then takes its place.
   * Where it cannot, `takeBack` gives the entry its values from before; left
   * out, the entry keeps the new ones. A first graph gets its name at once, so
   * nothing can go wrong with it once the entry is stored.
   */
  public replace(
    path: string,
    flow: BrewFlow,
    store: (path: string) => Promise<boolean>,
    takeBack?: () => Promise<boolean>,
  ): Promise<GraphReplacement> {
    return this.inTurn(() => this.replaceNow(path, flow, store, takeBack));
  }

  /** Never rejects: a file that is left over does no harm. */
  public async delete(path: string | undefined): Promise<void> {
    if (!path) {
      return;
    }
    try {
      await this.files.deleteInternalFile(path);
    } catch (error) {
      // After an import an entry can name a file that was never there.
      this.uiLog.warn('Graph - file not deleted', error);
    }
  }

  private async replaceNow(
    path: string,
    flow: BrewFlow,
    store: (path: string) => Promise<boolean>,
    takeBack?: () => Promise<boolean>,
  ): Promise<GraphReplacement> {
    if (!this.hasFiles()) {
      return (await store('')) ? 'replaced' : 'notStored';
    }
    const former = await this.settle(path);
    const written = former ? besideOf(path, 'new') : path;
    try {
      await this.write(written, flow);
    } catch (error) {
      this.uiLog.error('Graph - could not be written', error);
      return 'notWritten';
    }
    let stored = false;
    try {
      stored = await store(path);
    } finally {
      if (!stored) {
        await this.delete(written);
      }
    }
    if (!stored) {
      return 'notStored';
    }
    if (!former || (await this.takePlace(written, path))) {
      return 'replaced';
    }
    if (takeBack && !(await takeBack())) {
      this.uiLog.error('Graph - its entry could not be taken back');
    }
    return 'notReplaced';
  }

  private hasFiles(): boolean {
    return this.platform.is('capacitor');
  }

  private async isThere(path: string): Promise<boolean> {
    return (await this.files.statInternalFile(path)) !== undefined;
  }

  private async readFile(path: string): Promise<BrewFlow> {
    return (await this.files.readInternalJSONFile(path)) as BrewFlow;
  }

  /** One after the other: each finds the files where the one before put them. */
  private inTurn<R>(move: () => Promise<R>): Promise<R> {
    const result = this.moving.then(move);
    this.moving = result.catch(() => undefined);
    return result;
  }

  /**
   * Resolves whether there is a graph at `path`. A replacement can leave none
   * there: the app ended between its moves, or the former graph could not come
   * back. Then the graph that its entry was stored with is moved there first:
   * the new one, or the former one where the new one was given up.
   */
  private async settle(path: string): Promise<boolean> {
    if (await this.isThere(path)) {
      return true;
    }
    const former = besideOf(path, 'former');
    if (!(await this.isThere(former))) {
      return false;
    }
    const written = besideOf(path, 'new');
    const hasNew = await this.isThere(written);
    try {
      await this.files.renameInternalFile(hasNew ? written : former, path);
    } catch (error) {
      this.uiLog.error('Graph - could not be moved to its path', error);
      return false;
    }
    if (hasNew) {
      await this.delete(former);
    }
    return true;
  }

  /**
   * A move deletes the file at its target before it can fail. So the former
   * graph steps aside first: it comes back where the new one does not arrive,
   * and is deleted last.
   */
  private async takePlace(written: string, path: string): Promise<boolean> {
    const aside = besideOf(path, 'former');
    try {
      await this.files.renameInternalFile(path, aside);
      try {
        await this.files.renameInternalFile(written, path);
      } catch (error) {
        await this.files.renameInternalFile(aside, path);
        throw error;
      }
    } catch (error) {
      this.uiLog.error('Graph - the new one could not take its place', error);
      // Given up: settle() would take it for the graph of the entry.
      await this.delete(written);
      return false;
    }
    await this.delete(aside);
    return true;
  }
}

/** `brews/<uuid>_flow_profile.json` → `brews/<uuid>_flow_profile.new.json` */
function besideOf(path: string, what: 'new' | 'former'): string {
  return path.replace(/(\.json)?$/, `.${what}.json`);
}
