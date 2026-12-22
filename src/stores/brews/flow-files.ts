import { inject, Service } from '@angular/core';

import { Platform } from '@ionic/angular';

import type { BrewFlow } from '../../classes/brew/brewFlow';
import { UIFileHelper } from '../../services/uiFileHelper';
import { UILog } from '../../services/uiLog';

/**
 * What became of an entry that was to be stored with another graph. After
 * `notWritten` nothing was stored, after `notStored` entry and graph are as
 * they were, and after `notReplaced` the entry is stored without the graph.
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
   * is stored: the new one is written beside it and then takes its place. A
   * first graph gets its name at once, so nothing can go wrong with it once
   * the entry is stored.
   */
  public async replace(
    path: string,
    flow: BrewFlow,
    store: (path: string) => Promise<boolean>,
  ): Promise<GraphReplacement> {
    if (!this.hasFiles()) {
      return (await store('')) ? 'replaced' : 'notStored';
    }
    const former = (await this.files.statInternalFile(path)) !== undefined;
    const written = former ? besideOf(path) : path;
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
    return !former || (await this.takePlace(written, path))
      ? 'replaced'
      : 'notReplaced';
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

  private hasFiles(): boolean {
    return this.platform.is('capacitor');
  }

  private async takePlace(written: string, path: string): Promise<boolean> {
    try {
      await this.files.renameInternalFile(written, path);
      return true;
    } catch (error) {
      this.uiLog.error('Graph - could not replace the former one', error);
      return false;
    }
  }
}

/** `brews/<uuid>_flow_profile.json` → `brews/<uuid>_flow_profile.new.json` */
function besideOf(path: string): string {
  return path.replace(/(\.json)?$/, '.new.json');
}
