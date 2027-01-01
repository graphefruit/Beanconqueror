import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
} from '@angular/core';

import { IonContent, IonHeader } from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { HeaderButtonComponent } from '../../components/header/header-button.component';
import { HeaderComponent } from '../../components/header/header.component';
import { OpenRowComponent } from '../../components/ui/open-row/open-row.component';
import { appLanguage } from '../../services/i18n/app-language';
import { libraryLine } from '../../stores/sanremo/profile-text-rules';
import { SanremoLibraryStore } from '../../stores/sanremo/sanremo-library.store';
import { SanremoMachines } from '../../stores/sanremo/sanremo-machines.service';
import { machineWay } from '../preparation/machine/machine-way';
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
 * A row opens the profile with curve and stages, which also names a pressure
 * ceiling that was lowered.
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
    OpenRowComponent,
  ],
  styleUrl: './sanremo-page.scss',
  template: `
    <ion-header>
      <app-header [title]="title() | translate" [inPane]="way.inPane">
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
      <div class="sr-page">
        <p class="sr-note">{{ intro() }}</p>
        @if (rows().length > 0) {
          <section
            class="bq-section-card"
            [attr.aria-label]="'SANREMO_PROFILE_PROFILES' | translate"
          >
            @for (row of rows(); track row.id) {
              <app-open-row
                strong
                opens="page"
                [controlId]="'sanremo-profile-' + row.id"
                [name]="row.name"
                [hint]="row.line"
                (opened)="open(row.id)"
              />
            }
          </section>
        }
      </div>
    </ion-content>
  `,
})
export class SanremoLibraryPage {
  private readonly translate = inject(TranslateService);
  protected readonly way = machineWay();
  private readonly library = inject(SanremoLibraryStore);
  private readonly language = appLanguage();

  private readonly machineUuid = this.way.uuid ?? '';
  private readonly group = this.way.group;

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
    void this.way.back(sanremoProfilesPath(this.machineUuid));
  }

  protected open(id: string): void {
    void this.way.forward(sanremoProfilePath(this.machineUuid, id));
  }
}

export default SanremoLibraryPage;
