import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { numberText } from '../../stores/core/number-text';
import { SanremoImport } from '../../stores/sanremo/own-profile-rules';
import { sanremoProfileProblemKey } from '../../stores/sanremo/profile-rules';
import { sanremoLinkErrorKey } from '../../stores/sanremo/profile-share';
import { simulateSanremoProfile } from '../../stores/sanremo/profile-sim';
import {
  stageLine,
  stagesText,
  stageTitle,
} from '../../stores/sanremo/profile-text-rules';
import { SrProfileCurveComponent } from './sr-profile-curve.component';
import { closeSrSheet, SR_APPLY } from './sr-sheet';
import { srLine, srText } from './sr-text';

/**
 * A profile from a link or a file before it is saved (K9 "Profil aus
 * Link"): name, stages, curve and what changes on saving. It is saved as a
 * new profile only with "Save"; a damaged link saves nothing.
 */
@Component({
  selector: 'app-sr-import-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    SrProfileCurveComponent,
    IonButton,
    IonButtons,
    IonContent,
    IonFooter,
    IonHeader,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonToolbar,
  ],
  styleUrl: './sr-sheet.scss',
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="sr-sheet-head">
        <ion-buttons slot="start">
          <ion-button
            [attr.aria-label]="'CLOSE' | translate"
            (click)="close($event.target)"
          >
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
        <h1 class="sr-sheet-title">{{ title() | translate }}</h1>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="sr-body">
        @if (preview(); as shown) {
          <p class="sr-text summary">
            <b>{{ shown.name }}</b> · {{ shown.facts }}
          </p>
          <app-sr-profile-curve
            class="curve"
            [profile]="shown.profile"
            [language]="language()"
          />
          <ion-list class="bq-rows stages" inset>
            @for (stage of shown.stages; track $index) {
              <ion-item>
                <ion-label>
                  <span class="visually-hidden">{{ stage.said }}</span>
                  <span aria-hidden="true">
                    <span class="sr-stage">{{ stage.title }}</span>
                    <span class="sr-value">{{ stage.line }}</span>
                  </span>
                </ion-label>
              </ion-item>
            }
          </ion-list>
          @for (note of shown.notes; track $index) {
            <p class="sr-note">{{ note }}</p>
          }
        } @else {
          <p class="sr-text">{{ broken() }}</p>
        }
      </div>
    </ion-content>
    <ion-footer class="ion-no-border">
      <div class="sr-foot">
        @if (preview()) {
          <ion-button
            class="bq-secondary"
            fill="outline"
            (click)="close($event.target)"
          >
            {{ 'CANCEL' | translate }}
          </ion-button>
          <ion-button
            class="bq-primary main"
            color="accent"
            data-sr-focus
            (click)="save($event.target)"
          >
            {{ 'SAVE' | translate }}
          </ion-button>
        } @else {
          <ion-button
            class="bq-primary main"
            color="accent"
            data-sr-focus
            (click)="close($event.target)"
          >
            {{ 'CLOSE' | translate }}
          </ion-button>
        }
      </div>
    </ion-footer>
  `,
  styles: `
    .summary {
      margin-top: var(--bq-space-4);
    }

    .curve {
      margin-inline: 0;
    }

    .stages {
      margin-top: var(--bq-space-3);
    }

    .sr-stage {
      display: block;
      font-size: var(--bq-type-body);
      line-height: var(--bq-leading-body);
    }
  `,
})
export class SrImportSheetComponent {
  private readonly translate = inject(TranslateService);

  public readonly reading = input.required<SanremoImport>();
  /** The name it gets: its own, or with " (2)" when that is taken. */
  public readonly savedName = input('');
  public readonly source = input<'link' | 'file'>('link');
  public readonly language = input.required<string>();

  protected readonly title = computed(() => {
    if (!this.reading().ok) {
      return 'SANREMO_PROFILE_IMPORT_BROKEN_TITLE';
    }
    return this.source() === 'file'
      ? 'SANREMO_PROFILE_IMPORT_FILE_TITLE'
      : 'SANREMO_PROFILE_IMPORT_LINK_TITLE';
  });

  protected readonly preview = computed(() => {
    const reading = this.reading();
    if (!('recipe' in reading)) {
      return null;
    }
    const { profile, name } = reading.recipe;
    const points = simulateSanremoProfile(profile);
    const seconds = Math.round((points[points.length - 1]?.tenths ?? 0) / 10);
    const notes = this.notes(reading);
    return {
      name,
      profile,
      facts: [
        srText(this.translate, stagesText(profile.stages.length)),
        this.translate.instant('SANREMO_PROFILE_VALUE_S', {
          value: seconds,
        }) as string,
      ].join(' · '),
      stages: profile.stages.map((stage, index) => {
        const title = stageTitle(stage, index, this.language());
        const line = srLine(
          this.translate,
          stageLine(
            stage,
            index,
            index === profile.stages.length - 1,
            this.language(),
          ),
        );
        return {
          title: srText(this.translate, title.shown),
          line,
          said: `${srText(this.translate, title.said)}, ${line}`,
        };
      }),
      notes,
    };
  });

  protected readonly broken = computed(() => {
    const reading = this.reading();
    if (!('error' in reading)) {
      return '';
    }
    const why =
      reading.error === 'CHECKSUM'
        ? 'SANREMO_PROFILE_IMPORT_BROKEN_CHECKSUM'
        : sanremoLinkErrorKey(reading.error);
    return `${this.translate.instant(why) as string} ${this.translate.instant('SANREMO_PROFILE_IMPORT_NOTHING_SAVED') as string}`;
  });

  public constructor() {
    addIcons({ closeOutline });
  }

  /** What saving changes, and what would keep it off the machine. */
  private notes(reading: Extract<SanremoImport, { ok: true }>): string[] {
    const t = (key: string, params?: object) =>
      this.translate.instant(key, params) as string;
    return [
      ...(reading.ceilingLoweredFrom !== null
        ? [
            t('SANREMO_PROFILE_IMPORT_CEILING', {
              from: numberText(
                reading.ceilingLoweredFrom / 10,
                this.language(),
                {
                  max: 1,
                },
              ),
            }),
          ]
        : []),
      t('SANREMO_PROFILE_IMPORT_SAVED_AS', {
        name: this.savedName() || reading.recipe.name,
      }),
      ...(reading.controllerReset
        ? [t('PREPARATION_DEVICE.SANREMO_YOU_PROFILE_NOTE.CONTROLLER_RESET')]
        : []),
      ...reading.problems.map((problem) =>
        t(sanremoProfileProblemKey(problem), problem),
      ),
    ];
  }

  protected close(from: EventTarget | null): void {
    void closeSrSheet(from);
  }

  protected save(from: EventTarget | null): void {
    void closeSrSheet(from, undefined, SR_APPLY);
  }
}
