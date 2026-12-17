import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { IonBackButton, IonContent, IonHeader } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { BeanCardLevelsComponent } from '../../components/beans/bean-card-levels/bean-card-levels.component';
import { BeanCardPreviewComponent } from '../../components/beans/bean-card-preview/bean-card-preview.component';
import { HeaderComponent } from '../../components/header/header.component';
import { provideSettingsEditor } from '../../components/parameter/custom-parameter-editor';
import { FieldsPreviewSplitComponent } from '../../components/ui/fields-preview-split/fields-preview-split.component';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';

/**
 * Fields › Beans › On the card: the values of the bean card in its views
 * and the card they give. "Fields · Preview" on a phone, side by side on a
 * wide tablet. The bean card holds for every bean, so it has no template
 * and no tabs "Form · Card". It opens from Profile › Fields and from the
 * sheet "View" of the bean list, each in the stack of its tab.
 */
@Component({
  selector: 'app-fields-bean-card-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page', '[class.bq-page--wide]': 'split()' },
  providers: [provideSettingsEditor()],
  imports: [
    TranslatePipe,
    HeaderComponent,
    FieldsPreviewSplitComponent,
    BeanCardLevelsComponent,
    BeanCardPreviewComponent,
    IonHeader,
    IonBackButton,
    IonContent,
  ],
  template: `
    <ion-header>
      <app-header singleLine [title]="'BEAN_CARD_LEVELS_TITLE' | translate">
        <ion-back-button
          header-slot="start"
          icon="chevron-back-outline"
          [attr.aria-label]="'BACK' | translate"
          [defaultHref]="back"
        />
      </app-header>
    </ion-header>
    <ion-content>
      <app-fields-preview-split
        listLabel="PREPARATION_FORM_FIELDS"
        [split]="split()"
      >
        <ng-template #list><app-bean-card-levels /></ng-template>
        <ng-template #preview><app-bean-card-preview /></ng-template>
      </app-fields-preview-split>
    </ion-content>
  `,
})
export class FieldsBeanCardPage {
  protected readonly split = inject(TabletLayoutService).split;
  /** From the list of the beans back to it, else to Profile › Fields. */
  protected readonly back =
    (inject(ActivatedRoute).snapshot.data['back'] as string | undefined) ??
    '/home/profile/fields';
}

export default FieldsBeanCardPage;
