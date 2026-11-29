import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  OnInit,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonCard,
  IonCol,
  IonContent,
  IonFooter,
  IonGrid,
  IonHeader,
  IonItem,
  IonRadio,
  IonRadioGroup,
  IonRow,
  IonSpinner,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { GaggimateDevice } from '../../../classes/preparationDevice/gaggimate/gaggimateDevice';
import { GaggimateShotData } from '../../../classes/preparationDevice/gaggimate/gaggimateShotData';
import { GraphDisplayCardComponent } from '../../../components/graph-display-card/graph-display-card.component';
import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../../components/virtual-list/virtual-list.component';
import { UIAlert } from '../../../services/uiAlert';
import { UIHelper } from '../../../services/uiHelper';

@Component({
  selector: 'app-brew-modal-import-shot-gaggimate',
  templateUrl: './brew-modal-import-shot-gaggimate.component.html',
  styleUrls: ['./brew-modal-import-shot-gaggimate.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    VirtualListComponent,
    VirtualRowDirective,
    GraphDisplayCardComponent,
    TranslatePipe,
    IonHeader,
    IonContent,
    IonButton,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonRadioGroup,
    IonSpinner,
    IonCard,
    IonItem,
    IonRadio,
    IonGrid,
    IonFooter,
    IonRow,
    IonCol,
  ],
})
export class BrewModalImportShotGaggimateComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  private readonly translate = inject(TranslateService);

  readonly uiHelper = inject(UIHelper);
  private readonly uiAlert = inject(UIAlert);

  public static COMPONENT_ID: string = 'brew-modal-import-shot-gaggimate';

  public readonly gaggimateDevice = input<GaggimateDevice>();
  /**
   * Id and timestamp of the shot which was already imported into the brew, if
   * any. This shot is listed first and preselected, even if it is not part of
   * the latest shots anymore.
   */
  public readonly importedShotId = input(0);
  public readonly importedShotTimestamp = input(0);
  public readonly radioSelection = signal<number | undefined>(undefined);
  public readonly history = signal<GaggimateShotData[]>([]);
  public readonly entryKey = (entry: GaggimateShotData): number => entry.id;

  public readonly loading = signal(true);
  public readonly loadingCurrent = signal(0);
  public readonly loadingTotal = signal(0);
  public readonly loadingImportedShot = signal(false);
  private loadingCancelled = false;

  public ngOnInit() {
    this.readHistory();
  }

  private async readHistory() {
    // The loading state is shown inside the modal instead of a blocking spinner,
    // so the user is able to cancel it via the dismiss buttons
    this.loading.set(true);
    try {
      await this.fetchShotDetails();
    } finally {
      this.loading.set(false);
    }
  }

  public async fetchShotDetails() {
    const gaggimateDevice = this.gaggimateDevice();
    const alldatatoPush: GaggimateShotData[] = [];

    const recentShots = await gaggimateDevice.getRecentShots();
    if (this.loadingCancelled) {
      return;
    }

    if (!recentShots) {
      await this.uiAlert.showMessage(
        'PREPARATION_DEVICE.TYPE_GAGGIMATE.ERROR_RECENT_SHOT_LIST_UNAVAILABLE',
        'CARE',
        'OK',
        true,
      );
      return;
    }

    const recentShotsArray = JSON.parse(recentShots);

    if (recentShotsArray.length === 0) {
      await this.uiAlert.showMessage(
        'PREPARATION_DEVICE.TYPE_GAGGIMATE.ERROR_RECENT_SHOT_LIST_EMPTY',
        'CARE',
        'OK',
        true,
      );
    } else {
      const shotsToFetch = recentShotsArray.slice(
        0,
        gaggimateDevice.getLatestShotsToImport(),
      );
      await this.addImportedShotToList(shotsToFetch, recentShotsArray);
      if (this.loadingCancelled) {
        return;
      }

      this.loadingTotal.set(shotsToFetch.length);
      for (let i = 0; i < shotsToFetch.length; i++) {
        if (this.loadingCancelled) {
          return;
        }
        this.loadingCurrent.set(i + 1);
        try {
          const GaggimateShotDataEntry = new GaggimateShotData();

          const data = shotsToFetch[i];
          // The imported shot is always the first one, see addImportedShotToList()
          this.loadingImportedShot.set(
            i === 0 && Number(data?.id) === Number(this.importedShotId()),
          );

          if (data !== null) {
            GaggimateShotDataEntry.id = Number(data.id); // force id as a number
            GaggimateShotDataEntry.timestamp = data.timestamp;
            GaggimateShotDataEntry.profile = data.profile;
            GaggimateShotDataEntry.profileId = data.profileId;
            GaggimateShotDataEntry.duration = data.duration;
            GaggimateShotDataEntry.avgFlow = data.avgFlow;
            GaggimateShotDataEntry.avgTemp = data.avgTemp;
            GaggimateShotDataEntry.volume = data.volume;
            GaggimateShotDataEntry.maxPressure = data.maxPressure;
            GaggimateShotDataEntry.rating = data.rating ?? 0;
            GaggimateShotDataEntry.incomplete = data.incomplete;

            // Load the slog samples and the notes
            const shotData = await gaggimateDevice.getShotSlog(data.id);

            GaggimateShotDataEntry.brewFlow =
              GaggimateDevice.returnBrewFlowForShotData(
                shotData.samples,
                shotData.version,
              );
            GaggimateShotDataEntry.targetTemp =
              GaggimateDevice.returnTargetTemperatureForShotData(
                shotData.samples,
              );

            GaggimateShotDataEntry.notes =
              await gaggimateDevice.getShotNotesFile(data.id);

            if (data.hasNotes) {
              // console.log('has notes', data.id)
              // TODO: For future release, when the flag will be correctly populated, we should load the notes only on true
            }

            alldatatoPush.push(GaggimateShotDataEntry);
          }
        } catch (error) {
          console.error(`There was a problem fetching from GaggiMate:`, error);
        }
      }
    }

    if (alldatatoPush.length > 0) {
      /**We need to grab all data before we can push it else the virtual scrolling has issues **/
      this.history.set(alldatatoPush);
      const importedShotId = this.importedShotId();
      if (alldatatoPush.some((entry) => entry.id === importedShotId)) {
        // Preselect the shot which was imported into this brew before
        this.radioSelection.set(importedShotId);
      }
    } else {
      await this.uiAlert.showMessage(
        this.translate.instant(
          'PREPARATION_DEVICE.TYPE_GAGGIMATE.ERROR_RECENT_SHOT_LIST_EMPTY_POSSIBLE_VERSION_MISMATCH',
          {
            maxShotVersionSupported: gaggimateDevice.maxShotVersionSupported,
          },
        ),
        'CARE',
        'OK',
        true,
      );
    }
  }

  /**
   * Puts the shot which was already imported into the brew at the first
   * position of the list. If it is not part of the recent shots anymore, it is
   * looked up in the complete shot index of the GaggiMate.
   */
  private async addImportedShotToList(
    shotsToFetch: any[],
    recentShotsArray: any[],
  ) {
    const importedShotId = this.importedShotId();
    const importedShotTimestamp = this.importedShotTimestamp();
    if (!importedShotId) {
      return;
    }
    this.loadingImportedShot.set(true);
    // Shot ids are reused when the history on the GaggiMate is reset, so the
    // timestamp needs to match aswell (if we know it, older imports don't)
    const isImportedShot = (shot) =>
      Number(shot.id) === Number(importedShotId) &&
      (!importedShotTimestamp || shot.timestamp === importedShotTimestamp);

    const existingIndex = shotsToFetch.findIndex(isImportedShot);
    let importedShot =
      existingIndex >= 0
        ? shotsToFetch.splice(existingIndex, 1)[0]
        : recentShotsArray.find(isImportedShot);

    if (!importedShot) {
      try {
        importedShot = (await this.gaggimateDevice().getAllShots()).find(
          isImportedShot,
        );
      } catch (error) {
        console.error(`There was a problem fetching from GaggiMate:`, error);
      }
    }
    if (importedShot) {
      shotsToFetch.unshift(importedShot);
    }
  }

  public dismiss(): void {
    this.loadingCancelled = true;
    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      BrewModalImportShotGaggimateComponent.COMPONENT_ID,
    );
  }

  public choose(): void {
    let returningData;
    for (const entry of this.history()) {
      if (entry.id === this.radioSelection()) {
        returningData = entry;
        break;
      }
    }
    this.modalController.dismiss(
      {
        choosenData: returningData,
        dismissed: true,
      },
      undefined,
      BrewModalImportShotGaggimateComponent.COMPONENT_ID,
    );
  }
}
