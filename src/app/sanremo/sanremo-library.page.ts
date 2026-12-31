import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import {
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  NavController,
} from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { HeaderButtonComponent } from '../../components/header/header-button.component';
import { HeaderComponent } from '../../components/header/header.component';
import { appLanguage } from '../../services/i18n/app-language';
import { libraryLine } from '../../stores/sanremo/profile-text-rules';
import { SanremoLibraryStore } from '../../stores/sanremo/sanremo-library.store';
import { SanremoMachines } from '../../stores/sanremo/sanremo-machines.service';
import { sanremoProfilePath, sanremoProfilesPath } from './sanremo-paths';
import { srLine } from './sr-text';

const GROUP_TITLES: Readonly<Record<string, string>> = {
  builtin: 'SANREMO_PROFILE_BUILTIN',
  meticulous: 'Meticulous',
  decent: 'Decent',
  lever: 'Lever',
  turbo: 'Turbo',
  antigravity: 'Antigravity',
};

/**
 * One group of the shipped profiles, or all built-in ones.
 * A row opens the profile with curve and stages; a lowered pressure ceiling
 * is named in the row.
 */
@Component({
  selector: 'app-sanremo-library-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderButtonComponent,
    HeaderComponent,
    IonContent,
    IonHeader,
    IonItem,
    IonLabel,
    IonList,
  ],
  styleUrl: './sanremo-page.scss',
  template: `
    <ion-header>
      <app-header [title]="title() | translate">
        <app-header-button
          header-slot="start"
          icon="chevron-back-outline"
          buttonClass="back"
          [ariaLabel]="
            'SANREMO_PROFILE_BACK_TO'
              | translate: { name: 'SANREMO_PROFILE_PROFILES' | translate }
          "
          (clicked)="back()"
        />
      </app-header>
    </ion-header>
    <ion-content>
      <p class="sr-note">{{ intro() }}</p>
      @if (rows().length > 0) {
        <ion-list class="bq-rows sr-gap" inset>
          @for (row of rows(); track row.id) {
            <ion-item button detail="true" (click)="open(row.id)">
              <ion-label>
                <span class="sr-label">{{ row.name }}</span>
                <span class="sr-value">{{ row.line }}</span>
              </ion-label>
            </ion-item>
          }
        </ion-list>
      }
    </ion-content>
  `,
})
export class SanremoLibraryPage {
  private readonly translate = inject(TranslateService);
  private readonly navController = inject(NavController);
  private readonly library = inject(SanremoLibraryStore);
  private readonly language = appLanguage();
  private readonly route = inject(ActivatedRoute).snapshot.paramMap;

  private readonly machineUuid = this.route.get('uuid') ?? '';
  private readonly group = this.route.get('group') ?? '';

  protected readonly title = computed(
    () => GROUP_TITLES[this.group] ?? this.group,
  );
  private readonly profiles = computed(() =>
    (this.library.profiles() ?? []).filter(
      (profile) => profile.group === this.group,
    ),
  );
  protected readonly intro = computed(
    () =>
      this.translate.instant(
        this.group === 'builtin'
          ? 'SANREMO_PROFILE_BUILTIN_INTRO'
          : 'SANREMO_PROFILE_LIBRARY_INTRO',
        { count: this.profiles().length },
      ) as string,
  );
  protected readonly rows = computed(() =>
    this.profiles().map((profile) => ({
      id: profile.id,
      name: profile.name,
      line: srLine(this.translate, libraryLine(profile, this.language())),
    })),
  );

  public constructor() {
    inject(SanremoMachines).use(this.machineUuid, inject(DestroyRef));
  }

  /** To the list of profiles, also when the page was opened from elsewhere. */
  protected back(): void {
    void this.navController.navigateBack(sanremoProfilesPath(this.machineUuid));
  }

  protected open(id: string): void {
    void this.navController.navigateForward(
      sanremoProfilePath(this.machineUuid, id),
    );
  }
}

export default SanremoLibraryPage;
