import { inject, Service } from '@angular/core';

import { ModalController, NavController } from '@ionic/angular';

import { MILL_ACTION } from '../../../enums/mills/millActions';
import { GrinderStandings } from '../../../services/grinder-standings';
import { appText } from '../../../services/i18n/app-language';
import { ScreenLoader } from '../../../services/screenLoader/screen-loader.service';
import { GrinderAction } from '../../../stores/mills/grinder-view-rules';
import { grinderPageLink } from '../mill-link';
import type { GrinderPage, GrinderPageOrigin } from './grinder.page';

/** Where somebody comes from who goes to the Bluetooth grinder of a mill. */
export interface GrinderPlace {
  readonly from: GrinderPageOrigin;
  /**
   * Loads the page where the mill is shown over a brew, which stays below. Whoever is
   * there brings it: the page leads to the form, and that back to all that leads here.
   */
  readonly pageOverBrew?: () => Promise<{
    readonly GrinderPage: typeof GrinderPage;
  }>;
}

/** The ways from a mill to its Bluetooth grinder: the wizard and its page. */
@Service()
export class GrinderWay {
  private readonly modalController = inject(ModalController);
  private readonly navController = inject(NavController);
  private readonly screens = inject(ScreenLoader);
  private readonly standings = inject(GrinderStandings);
  private readonly text = appText();

  /** Carries out `action` for the mill `uuid` where there is no column for it. */
  public async go(
    uuid: string,
    action: GrinderAction,
    place: GrinderPlace,
  ): Promise<void> {
    if (action === MILL_ACTION.CONNECT_GRINDER) {
      await this.openWizard(uuid);
      return;
    }
    const isOpen = await this.openPage(uuid, place);
    if (isOpen && action === MILL_ACTION.RECONNECT_GRINDER) {
      await this.standings.connect(uuid);
    }
  }

  /** The wizard over everything; resolves whether a grinder was connected. */
  public async openWizard(uuid: string, isNew = false): Promise<boolean> {
    // Loaded here: the start of the app does not need it.
    const loaded = await this.screens.load(
      () => import('./grinder-wizard.component'),
    );
    return (
      !!loaded &&
      loaded.GrinderWizardComponent.open(this.modalController, { uuid, isNew })
    );
  }

  /** The page of the grinder; resolves once it is there, `false` where it is not. */
  public async openPage(
    uuid: string,
    { from, pageOverBrew }: GrinderPlace,
  ): Promise<boolean> {
    if (!pageOverBrew) {
      return this.navController.navigateForward(grinderPageLink(uuid), {
        queryParams: { from },
      });
    }
    const loaded = await this.screens.load(pageOverBrew);
    if (!loaded) {
      return false;
    }
    const modal = await this.modalController.create({
      component: loaded.GrinderPage,
      id: loaded.GrinderPage.COMPONENT_ID,
      componentProps: { uuid, from },
      htmlAttributes: { 'aria-label': this.text('GRINDER.SETTINGS') },
    });
    await modal.present();
    return true;
  }
}
