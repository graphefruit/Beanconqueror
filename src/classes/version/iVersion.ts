import { IVersion } from '../../interfaces/version/iVersion';
import { Config } from '../objectConfig/objectConfig';

export class Version implements IVersion {
  public config: Config;
  /**
   * The update screens seen before `user.whats_new_seen` was stored; only
   * read, its highest version counts as seen (whatsNewAtStart()).
   */
  public alreadyDisplayedVersions: string[];
  public updatedDataVersions: string[];

  constructor() {
    this.alreadyDisplayedVersions = [];
    this.updatedDataVersions = [];
    this.config = new Config();
  }

  public initializeByObject(versionObj: IVersion): void {
    Object.assign(this, versionObj);
  }

  public pushUpdatedDataVersion(updatedDataVersion: string) {
    this.updatedDataVersions.push(updatedDataVersion);
  }

  public checkIfDataVersionWasUpdated(_updatedDataVersion: string) {
    const foundEntries = this.updatedDataVersions.find(
      (e) => e === _updatedDataVersion,
    );
    if (foundEntries && foundEntries.length > 0) {
      return true;
    }
    return false;
  }
}
