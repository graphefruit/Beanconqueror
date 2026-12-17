import { computed, inject, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  archiveOutline,
  arrowUndoOutline,
  bagAddOutline,
  flameOutline,
  imagesOutline,
  listOutline,
  pencilOutline,
  trashOutline,
} from 'ionicons/icons';

import { TranslateService } from '@ngx-translate/core';

import {
  ActionSheetComponent,
  sheetGroupsOf,
} from '../../components/ui/action-sheet/action-sheet.component';
import { DeleteSheetComponent } from '../../components/ui/delete-sheet/delete-sheet.component';
import GREEN_BEAN_TRACKING from '../../data/tracking/greenBeanTracking';
import { GREEN_BEAN_ACTION } from '../../enums/green-beans/greenBeanAction';
import { IGreenBean } from '../../interfaces/green-bean/iGreenBean';
import { appLanguage, appText } from '../../services/i18n/app-language';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIGreenBeanHelper } from '../../services/uiGreenBeanHelper';
import { UIImage } from '../../services/uiImage';
import { DeepReadonly } from '../../stores/core/read-only';
import { DeleteChoice } from '../../stores/delete-flow';
import { greenBeanMenu } from '../../stores/green-beans/green-bean-action-rules';
import { GreenBeanActionRunner } from '../../stores/green-beans/green-bean-action-runner';
import {
  GreenBeanDeleteCounts,
  greenBeanDeleteTexts,
  greenBeanStock,
} from '../../stores/green-beans/green-bean-rules';
import { toLegacyGreenBean } from '../../stores/green-beans/green-bean.store';
import { roastStats } from '../../stores/roasts/roast-history-rules';
import { RoastIndexStore } from '../../stores/roasts/roast-index.store';
import { RoastOpener } from '../roasting-section/roast/roast-opener';
import {
  greenBeanRestLine,
  greenBeanSheetLine,
  translated,
} from './green-bean-texts';

type GreenBeanEntry = DeepReadonly<IGreenBean>;

/** What carrying out an action needs of the page it was chosen on. */
export interface GreenBeanActionPlace {
  /** The green bean has left the list it was in: archived, taken back or deleted. */
  readonly gone?: () => void;
  /** Shows the details of the green bean. */
  readonly details?: () => Promise<void>;
}

/**
 * The menu "…" of a green bean, of its card and of its details: shows the
 * entries of `greenBeanMenu` in the sheet "More actions" and carries out
 * the one picked, as the buttons of its card and details do.
 */
@Service()
export class GreenBeanMenu {
  private readonly runner = inject(GreenBeanActionRunner);
  private readonly helper = inject(UIGreenBeanHelper);
  private readonly roastOpener = inject(RoastOpener);
  private readonly uiImage = inject(UIImage);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly translate = inject(TranslateService);
  private readonly roastIndex = inject(RoastIndexStore).index;
  private readonly t = appText();
  private readonly language = appLanguage();

  /** Green beans hidden while Undo of their deletion is offered. */
  public readonly hidden = this.runner.hidden;

  public constructor() {
    // The icons of the sheet (green-bean-action-rules).
    addIcons({
      archiveOutline,
      arrowUndoOutline,
      bagAddOutline,
      flameOutline,
      imagesOutline,
      listOutline,
      pencilOutline,
      trashOutline,
    });
  }

  /** Shows the sheet of `greenBean`; the role of the entry picked. */
  public async pick(
    greenBean: GreenBeanEntry,
    inDetail: boolean,
  ): Promise<GREEN_BEAN_ACTION | undefined> {
    this.uiAnalytics.trackEvent(
      GREEN_BEAN_TRACKING.TITLE,
      GREEN_BEAN_TRACKING.ACTIONS.POPOVER_ACTIONS,
    );
    const stats = roastStats(
      this.roastIndex().byGreenBean.get(greenBean.config.uuid) ?? [],
    );
    const language = this.language();
    const line = greenBeanSheetLine(
      greenBeanRestLine({
        weight: greenBean.weight,
        stock: greenBeanStock(greenBean.weight, stats.green),
        used: stats.green,
        detail: false,
        language,
        t: this.t,
      }),
      stats.count,
      language,
      this.t,
    );
    return (await ActionSheetComponent.pick(this.modalController, {
      id: 'green-bean-actions',
      title: greenBean.name,
      subtitle: line.parts,
      subtitleSaid: line.said,
      groups: computed(() =>
        sheetGroupsOf(greenBeanMenu(greenBean, inDetail), String),
      ),
      tablet: this.tabletLayout.tablet(),
    })) as GREEN_BEAN_ACTION | undefined;
  }

  /** Carries out `role` on `greenBean`. */
  public async run(
    greenBean: GreenBeanEntry,
    role: GREEN_BEAN_ACTION | undefined,
    place: GreenBeanActionPlace = {},
  ): Promise<void> {
    const gone = place.gone ?? (() => undefined);
    const ref = { uuid: greenBean.config.uuid, name: greenBean.name };
    switch (role) {
      case GREEN_BEAN_ACTION.DETAIL:
        await place.details?.();
        return;
      case GREEN_BEAN_ACTION.EDIT:
        await this.helper.editGreenBean(greenBean);
        return;
      case GREEN_BEAN_ACTION.TRANSFER_ROAST:
        this.track(GREEN_BEAN_TRACKING.ACTIONS.TRANSFER_ROAST);
        await this.roastOpener.record(greenBean);
        return;
      case GREEN_BEAN_ACTION.REPEAT:
        this.track(GREEN_BEAN_TRACKING.ACTIONS.REPEAT);
        await this.helper.repeatGreenBean(greenBean);
        return;
      case GREEN_BEAN_ACTION.PHOTO_GALLERY:
        this.track(GREEN_BEAN_TRACKING.ACTIONS.PHOTO_VIEW);
        await this.uiImage.viewPhotos(toLegacyGreenBean(greenBean));
        return;
      case GREEN_BEAN_ACTION.BEANS_CONSUMED:
        if (await this.runner.archive(ref)) {
          gone();
        }
        return;
      case GREEN_BEAN_ACTION.UNARCHIVE:
        this.track(GREEN_BEAN_TRACKING.ACTIONS.UNARCHIVE);
        if (await this.runner.unarchive(ref)) {
          gone();
        }
        return;
      case GREEN_BEAN_ACTION.DELETE:
        await this.runner.delete(
          ref,
          (counts) => this.askDelete(greenBean, counts),
          (counts) => this.along(counts),
          gone,
        );
        return;
    }
  }

  /** The sheet that names what goes along; archived, only deleting and "Cancel". */
  private askDelete(
    greenBean: GreenBeanEntry,
    counts: GreenBeanDeleteCounts,
  ): Promise<DeleteChoice> {
    const texts = greenBeanDeleteTexts(counts, this.language());
    const archived = !!greenBean.finished;
    return DeleteSheetComponent.ask(
      this.modalController,
      this.translate,
      this.tabletLayout.tablet(),
      {
        brews: counts.beans,
        titlePlural: 'BEAN_DELETE_SHEET_TITLE',
        deletePlural: archived
          ? 'GREEN_BEAN_DELETE_SHEET_DELETE_ARCHIVED'
          : 'GREEN_BEAN_DELETE_SHEET_DELETE',
        params: { name: greenBean.name },
        text: texts.text.map((text) => translated(this.t, text)).join(' '),
        archived,
      },
    );
  }

  /** " · mit 4 Röstbohnen und 35 Brühungen" for the message with Undo. */
  private along(counts: GreenBeanDeleteCounts): string {
    const [along] = greenBeanDeleteTexts(counts, this.language()).along;
    return along ? ` · ${translated(this.t, along)}` : '';
  }

  private track(action: string): void {
    this.uiAnalytics.trackEvent(GREEN_BEAN_TRACKING.TITLE, action);
  }
}
