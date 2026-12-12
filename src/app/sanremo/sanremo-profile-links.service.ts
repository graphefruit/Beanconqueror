import { inject, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIToast } from '../../services/uiToast';
import {
  readSanremoLink,
  SanremoImport,
  uniqueProfileName,
} from '../../stores/sanremo/own-profile-rules';
import { SanremoProfileCommands } from '../../stores/sanremo/sanremo-profile-commands';
import { SanremoProfileStorage } from '../../stores/sanremo/sanremo-profile-storage';
import { SanremoProfileStore } from '../../stores/sanremo/sanremo-profile.store';
import { SrImportSheetComponent } from './sr-import-sheet.component';
import { openSrSheet, SR_APPLY } from './sr-sheet';

/**
 * A shared profile, from a link or a file, shown before it is saved and
 * saved as a new profile only with "Save" (K9 "Profil aus Link"). It opens
 * over whatever page is shown.
 */
@Service()
export class SanremoProfileLinks {
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService).tablet;
  private readonly translate = inject(TranslateService);
  private readonly toast = inject(UIToast);
  private readonly storage = inject(SanremoProfileStorage);
  private readonly store = inject(SanremoProfileStore);
  private readonly commands = inject(SanremoProfileCommands);

  /** Resolves the uuid of the saved profile; undefined when nothing was saved. */
  public open(link: string): Promise<string | undefined> {
    return this.preview(readSanremoLink(link), 'link');
  }

  public async preview(
    reading: SanremoImport,
    source: 'link' | 'file',
  ): Promise<string | undefined> {
    // The names are known, and a save is taken, once the profiles were read.
    await this.storage.readOnce().catch(() => undefined);
    const taken = this.store.profiles().map((profile) => profile.name);
    const savedName =
      'recipe' in reading ? uniqueProfileName(reading.recipe.name, taken) : '';
    const { role } = await openSrSheet(
      this.modalController,
      this.tablet(),
      SrImportSheetComponent,
      {
        reading,
        savedName,
        source,
        language: this.translate.getCurrentLang() ?? 'en',
      },
      this.translate.instant(
        reading.ok
          ? 'SANREMO_PROFILE_IMPORT_LINK_TITLE'
          : 'SANREMO_PROFILE_IMPORT_BROKEN_TITLE',
      ) as string,
    );
    if (role !== SR_APPLY || !('recipe' in reading)) {
      return undefined;
    }
    const uuid = await this.commands.addRecipe(reading.recipe, {
      ceilingLoweredFrom: reading.ceilingLoweredFrom,
    });
    if (uuid) {
      void this.toast.showInfoToast(
        this.translate.instant('SANREMO_PROFILE_IMPORT_SAVED', {
          name: savedName,
        }) as string,
        false,
      );
    }
    return uuid;
  }
}
