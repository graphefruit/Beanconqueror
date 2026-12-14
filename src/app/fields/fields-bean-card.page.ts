import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonBackButton,
  IonContent,
  IonHeader,
  IonLabel,
  IonSegment,
  IonSegmentButton,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { BeanCardLevelsComponent } from '../../components/beans/bean-card-levels/bean-card-levels.component';
import { BeanCardPreviewComponent } from '../../components/beans/bean-card-preview/bean-card-preview.component';
import { HeaderComponent } from '../../components/header/header.component';
import { provideSettingsEditor } from '../../components/parameter/custom-parameter-editor';
import { TabPanelDirective } from '../../directive/tab-panel.directive';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { SettingsEditor } from '../settings/settings-editor';

/**
 * Fields › Beans › On the card: the values of the bean card in its views
 * and the card they give. "Fields · Preview" on a phone, side by side on a
 * wide tablet. The bean card holds for every bean, so it has no template
 * and no tabs "Form · Card".
 */
@Component({
  selector: 'app-fields-bean-card-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page', '[class.bq-page--wide]': 'split()' },
  providers: [provideSettingsEditor()],
  imports: [
    FormsModule,
    TranslatePipe,
    TabPanelDirective,
    HeaderComponent,
    BeanCardLevelsComponent,
    BeanCardPreviewComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
  ],
  template: `
    <ion-header>
      <app-header singleLine [title]="'BEAN_CARD_LEVELS_TITLE' | translate">
        <ion-back-button
          header-slot="start"
          icon="chevron-back-outline"
          [attr.aria-label]="'BACK' | translate"
          defaultHref="/home/profile/fields"
        />
      </app-header>
    </ion-header>
    <ion-content>
      @if (split()) {
        <!-- Tablet: the list and what it gives side by side. -->
        <div class="side-by-side">
          <div><app-bean-card-levels /></div>
          <section [attr.aria-label]="'PREPARATION_FIELDS_PREVIEW' | translate">
            <app-bean-card-preview [settings]="settings()" />
          </section>
        </div>
      } @else {
        <div class="segment">
          <ion-segment
            [attr.aria-label]="'VIEW' | translate"
            [ngModel]="segment()"
            (ngModelChange)="segment.set($event)"
          >
            <ion-segment-button value="fields">
              <ion-label>{{ 'PREPARATION_FORM_FIELDS' | translate }}</ion-label>
            </ion-segment-button>
            <ion-segment-button value="preview">
              <ion-label>{{
                'PREPARATION_FIELDS_PREVIEW' | translate
              }}</ion-label>
            </ion-segment-button>
          </ion-segment>
        </div>
        <div appTabPanel>
          @if (segment() === 'fields') {
            <app-bean-card-levels />
          } @else {
            <app-bean-card-preview [settings]="settings()" />
          }
        </div>
      }
    </ion-content>
  `,
  styles: `
    .segment {
      padding: var(--bq-space-2) var(--bq-gutter) 0;
    }

    /* As wide as the rows below it. */
    ion-segment {
      padding-inline: 0;
    }

    ion-segment-button {
      min-height: 44px;
    }

    /* At large text a label breaks with a hyphen, never cut off with "…". */
    ion-segment-button ion-label {
      white-space: normal;
      text-overflow: clip;
      hyphens: auto;
      overflow-wrap: normal;
    }

    .side-by-side {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      align-items: start;
    }

    .side-by-side > section {
      border-inline-start: 1px solid var(--bq-border-card);
    }

    .side-by-side > div {
      width: 100%;
      max-width: 480px;
      margin-inline: auto;
    }
  `,
})
export class FieldsBeanCardPage {
  protected readonly settings = inject(SettingsEditor).settings;
  protected readonly split = inject(TabletLayoutService).split;
  protected readonly segment = signal<'fields' | 'preview'>('fields');
}

export default FieldsBeanCardPage;
