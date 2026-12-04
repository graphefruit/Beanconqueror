import { inject, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import {
  ActionsPopoverComponent,
  popoverAction,
} from '../../components/actions-popover/actions-popover.component';
import MILL_TRACKING from '../../data/tracking/millTracking';
import { MILL_ACTION } from '../../enums/mills/millActions';
import { IMill } from '../../interfaces/mill/iMill';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { BrewUsageStore } from '../../stores/brews/brew-usage.store';
import { numberText } from '../../stores/core/number-text';
import { DeepReadonly } from '../../stores/core/read-only';
import { millActions } from '../../stores/mills/mill-action-rules';
import {
  MillActionRunner,
  MillDeleteChoice,
  MillRef,
} from '../../stores/mills/mill-action-runner';
import { countKey } from '../../stores/mills/mill-card-rules';
import {
  MILL_DELETE_CHOSEN,
  MillDeleteSheetComponent,
} from './mill-delete-sheet/mill-delete-sheet.component';

/**
 * The menu "…" of a grinder, of its card and of its detail (A18): shows the
 * entries of `millActions` at the button and carries out the one picked.
 */
@Service()
export class MillMenu {
  private readonly usage = inject(BrewUsageStore);
  private readonly runner = inject(MillActionRunner);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly translate = inject(TranslateService);

  /** Shows the menu at the button `event` came from; the entry picked. */
  public async pick(
    mill: DeepReadonly<IMill>,
    event: MouseEvent,
  ): Promise<string | undefined> {
    this.uiAnalytics.trackEvent(
      MILL_TRACKING.TITLE,
      MILL_TRACKING.ACTIONS.POPOVER_ACTIONS,
    );
    const brews = this.usage.byMill().get(mill.config.uuid)?.brews ?? 0;
    const language = this.translate.getCurrentLang() ?? 'en';
    const items = millActions(mill, { brews }).map((entry) =>
      popoverAction({
        role: entry.role,
        // "Show brews · 12": the menu's translate pipe keeps a text that is
        // no key as it is.
        translationKey:
          entry.count === undefined
            ? entry.translationKey
            : `${this.translate.instant(entry.translationKey) as string} · ${numberText(entry.count, language, { max: 0 })}`,
        icon: entry.icon,
      }),
    );
    return ActionsPopoverComponent.pick(this.modalController, {
      id: 'mill-popover-actions',
      openedBy: event,
      items,
      breakpoints: [0, 0.5, 1],
      initialBreakpoint: 0.5,
    });
  }

  /**
   * Carries out `role`. `gone` is called once the grinder has left the list
   * it was in: archived, restored, or hidden while deleting it can be undone.
   */
  public async run(
    mill: DeepReadonly<IMill>,
    role: string | undefined,
    gone: () => void,
  ): Promise<void> {
    const ref: MillRef = { uuid: mill.config.uuid, name: mill.name };
    switch (role as MILL_ACTION | undefined) {
      case MILL_ACTION.SHOW_BREWS:
        await this.uiBrewHelper.showAssociatedBrews(ref.uuid, 'mill');
        break;
      case MILL_ACTION.ARCHIVE:
        if (await this.runner.archive(ref)) {
          gone();
        }
        break;
      case MILL_ACTION.UNARCHIVE:
        if (await this.runner.unarchive(ref)) {
          gone();
        }
        break;
      case MILL_ACTION.DELETE: {
        // The card is hidden as soon as Undo is offered, and the focus moves
        // on then, not once the deletion is done.
        const result = await this.runner.delete(
          ref,
          (count) => this.askDelete(count),
          gone,
        );
        if (result === 'archived') {
          gone();
        }
        break;
      }
      default:
        break;
    }
  }

  private async askDelete(brews: number): Promise<MillDeleteChoice> {
    const title = countKey('MILL_DELETE_SHEET_TITLE', brews);
    const modal = await this.modalController.create({
      component: MillDeleteSheetComponent,
      cssClass: 'bq-sheet',
      ...(this.tabletLayout.tablet()
        ? {}
        : { breakpoints: [0, 1], initialBreakpoint: 1 }),
      componentProps: { brews },
      // The sheet has no visible title of its own for the dialog's name.
      htmlAttributes: {
        'aria-label': this.translate.instant(title.key, title.params) as string,
      },
    });
    await modal.present();
    const { data, role } = await modal.onWillDismiss<MillDeleteChoice>();
    return role === MILL_DELETE_CHOSEN ? data : undefined;
  }
}
