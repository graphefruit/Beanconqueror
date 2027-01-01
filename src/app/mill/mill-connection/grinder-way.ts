import { inject, Service } from '@angular/core';

import { ModalController, NavController } from '@ionic/angular';

import { MILL_ACTION } from '../../../enums/mills/millActions';
import { GrinderStandings } from '../../../services/grinder-standings';
import { appText } from '../../../services/i18n/app-language';
import { ScreenLoader } from '../../../services/screenLoader/screen-loader.service';
import { GrinderAction } from '../../../stores/mills/grinder-view-rules';
import { grinderPageLink } from '../mill-link';
import type { GrinderPageOrigin } from './grinder.page';

/** Where somebody comes from who goes to the Bluetooth grinder of a mill. */
export interface GrinderPlace {
  readonly from: GrinderPageOrigin;
  /** The mill is shown over a brew, which stays below. */
  readonly inModal?: boolean;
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
    // Loaded here, as is the page: the start of the app needs neither.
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
    { from, inModal }: GrinderPlace,
  ): Promise<boolean> {
    if (!inModal) {
      return this.navController.navigateForward(grinderPageLink(uuid), {
        queryParams: { from },
      });
    }
    const loaded = await this.screens.load(() => import('./grinder.page'));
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
