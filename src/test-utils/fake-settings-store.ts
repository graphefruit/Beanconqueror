import { ISettings } from '../interfaces/settings/iSettings';

/**
 * Stands in for `SettingsStore.update`: each change runs on its own empty
 * draft, which is recorded in `writes`. `fail` makes the next writes
 * resolve false, like a save that did not go through.
 */
export class FakeSettingsStore {
  public readonly writes: Partial<ISettings>[] = [];
  public fail = false;

  public update(change: (draft: ISettings) => void): Promise<boolean> {
    const draft = {} as ISettings;
    change(draft);
    this.writes.push({ ...draft });
    return Promise.resolve(!this.fail);
  }
}
