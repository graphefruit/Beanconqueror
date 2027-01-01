import type { SavedBrew } from '../../../../stores/brews/brew-follow-ups';
import type {
  BrewFormSave,
  BrewSaveRunner,
  EditedBrew,
  NewBrew,
} from '../../../../stores/brews/brew-save-runner';

/** What a form has handed over to be stored, by hand, by itself or as an edited one. */
type Handed = Pick<BrewFormSave, 'way'> & Partial<NewBrew & EditedBrew>;

/** Takes the brew of a form in the place of BrewSaveRunner; nothing follows it. */
export class StoredBrews implements Pick<
  BrewSaveRunner,
  'saveForm' | 'add' | 'edit'
> {
  /** All that was tried. */
  public readonly tried: Handed[] = [];
  /** Resolves to whether the brew can be stored, once it is. */
  public writes: () => Promise<boolean> = () => Promise.resolve(true);
  private way: BrewFormSave['way'];

  public async saveForm(form: BrewFormSave): Promise<void> {
    if (form.saving()) {
      return;
    }
    form.saving.set(true);
    this.way = form.way;
    const saved = await form.store();
    form.saving.set(saved !== undefined);
    if (saved) {
      await form.close();
    }
  }

  public add(brew: NewBrew): Promise<SavedBrew | undefined> {
    return this.write(brew);
  }

  public edit(brew: EditedBrew): Promise<SavedBrew | undefined> {
    return this.write(brew);
  }

  private async write(
    toStore: NewBrew | EditedBrew,
  ): Promise<SavedBrew | undefined> {
    this.tried.push({ ...toStore, way: this.way });
    return (await this.writes())
      ? { brew: toStore.brew, flowProfileLost: false }
      : undefined;
  }
}
