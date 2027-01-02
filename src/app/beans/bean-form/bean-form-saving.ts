import { inject } from '@angular/core';

import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import GREEN_BEAN_TRACKING from '../../../data/tracking/greenBeanTracking';
import TrackContentImpression from '../../../data/tracking/trackContentImpression/trackContentImpression';
import { IBean } from '../../../interfaces/bean/iBean';
import { IGreenBean } from '../../../interfaces/green-bean/iGreenBean';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIToast } from '../../../services/uiToast';
import { BeanCommands } from '../../../stores/beans/bean-commands';
import {
  PackGroupCommands,
  PacksDone,
} from '../../../stores/beans/pack-group-commands';
import { GreenBeanCommands } from '../../../stores/green-beans/green-bean-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';

type Fields = Partial<IBean> & Partial<IGreenBean>;

/** A bag bought again: of the coffee `from`, on one card with it where `join` is set. */
export interface RebuyTarget {
  readonly from: string;
  readonly join: boolean;
  /** The template was already changed, so the page asks before it is lost. */
  readonly changed: boolean;
}

/**
 * What the bean page does around its fields: the writes through the
 * commands of beans and green beans, copied photos, and the toasts and
 * tracking of before. To be created while the page is constructed.
 */
export class BeanFormSaving {
  private readonly beanCommands = inject(BeanCommands);
  private readonly packCommands = inject(PackGroupCommands);
  private readonly greenBeanCommands = inject(GreenBeanCommands);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiToast = inject(UIToast);
  private readonly settings = inject(SettingsStore).settings;

  public trackOpen(green: boolean, editing: boolean): void {
    if (green) {
      this.uiAnalytics.trackEvent(
        GREEN_BEAN_TRACKING.TITLE,
        editing
          ? GREEN_BEAN_TRACKING.ACTIONS.EDIT
          : GREEN_BEAN_TRACKING.ACTIONS.ADD,
      );
    } else {
      this.uiAnalytics.trackEvent(
        BEAN_TRACKING.TITLE,
        editing ? BEAN_TRACKING.ACTIONS.EDIT : BEAN_TRACKING.ACTIONS.ADD,
      );
    }
  }

  /** Copies of the photos of a template; a photo that cannot be copied is left out. */
  public async copyPhotos(paths: readonly string[]): Promise<string[]> {
    const copies: string[] = [];
    for (const path of paths) {
      try {
        copies.push(await this.uiFileHelper.duplicateInternalFile(path));
      } catch {
        // Left out of the new entry; the template keeps its photo.
      }
    }
    return copies;
  }

  /**
   * Stores a new entry as `start` with `fields` changed, or writes the
   * changed `fields` onto the stored one; resolves whether it was saved.
   */
  public write(
    green: boolean,
    start: Fields,
    fields: Fields,
  ): Promise<boolean> {
    const uuid = start.config?.uuid;
    if (green) {
      return uuid
        ? this.greenBeanCommands.edit(uuid, fields)
        : this.greenBeanCommands.add({ ...start, ...fields } as IGreenBean);
    }
    return uuid
      ? this.beanCommands.saveEdit(uuid, fields)
      : this.beanCommands.add({ ...start, ...fields } as IBean);
  }

  /** Stores the bag bought again; undefined when it was not saved. */
  public rebuy(
    { from, join }: RebuyTarget,
    start: Fields,
    fields: Fields,
  ): Promise<PacksDone | undefined> {
    return this.packCommands.buyAgain(
      from,
      { ...start, ...fields } as IBean,
      join,
    );
  }

  /** The toast and tracking once an entry is saved. */
  public report(
    green: boolean,
    editing: boolean,
    saved: Fields,
    quiet: boolean,
  ): void {
    if (green) {
      void this.uiToast.showInfoToast(
        editing
          ? 'TOAST_GREEN_BEAN_EDITED_SUCCESSFULLY'
          : 'TOAST_GREEN_BEAN_ADDED_SUCCESSFULLY',
      );
      this.uiAnalytics.trackEvent(
        GREEN_BEAN_TRACKING.TITLE,
        editing
          ? GREEN_BEAN_TRACKING.ACTIONS.EDIT_FINISH
          : GREEN_BEAN_TRACKING.ACTIONS.ADD_FINISH,
      );
      return;
    }
    if (editing) {
      void this.uiToast.showInfoToast('TOAST_BEAN_EDITED_SUCCESSFULLY');
      this.uiAnalytics.trackEvent(
        BEAN_TRACKING.TITLE,
        BEAN_TRACKING.ACTIONS.EDIT_FINISH,
      );
      this.uiAnalytics.trackEvent(
        BEAN_TRACKING.TITLE,
        BEAN_TRACKING.ACTIONS.EDIT_ROASTER + '_' + saved.roaster,
        saved.name,
      );
      return;
    }
    this.trackAdded(saved);
    if (!quiet) {
      void this.uiToast.showInfoToast('TOAST_BEAN_ADDED_SUCCESSFULLY');
    }
  }

  private trackAdded({ name, roaster }: Fields): void {
    void this.uiAnalytics.trackBulkEvents([
      {
        category: BEAN_TRACKING.TITLE,
        action: BEAN_TRACKING.ACTIONS.ADD_FINISH,
        name: `${name}_${roaster || '-'}`,
      },
      {
        category: BEAN_TRACKING.TITLE,
        action: `${BEAN_TRACKING.ACTIONS.ADD_ROASTER}_${roaster || '-'}`,
        name,
      },
      // Which bean fields are in use.
      ...Object.entries(this.settings().bean_manage_parameters)
        .filter(([, on]) => on === true)
        .map(([key]) => ({
          category: BEAN_TRACKING.TITLE,
          action: BEAN_TRACKING.ACTIONS.BEAN_PARAMETER_USED,
          name: key,
        })),
    ]);
    void this.uiAnalytics.trackBulkContentImpressions(
      roaster
        ? [
            {
              contentName: TrackContentImpression.STATISTICS_ROASTER_NAME,
              contentPiece: roaster,
            },
            {
              contentName: TrackContentImpression.STATISTICS_BEAN_ROASTER_NAME,
              contentPiece: `${roaster} | ${name}`,
            },
          ]
        : [
            {
              contentName: TrackContentImpression.STATISTICS_BEAN_ROASTER_NAME,
              contentPiece: ` - | ${name}`,
            },
          ],
    );
  }
}
