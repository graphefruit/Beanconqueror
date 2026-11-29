import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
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

import { HeaderComponent } from '../../../components/header/header.component';
import { TabPanelDirective } from '../../../directive/tab-panel.directive';
import { BeanParameterSegment } from '../bean-parameter-fields';
import { BeanParameterFieldsComponent } from '../bean-parameter-fields/bean-parameter-fields.component';

@Component({
  selector: 'app-bean-list-view-parameter',
  templateUrl: './bean-list-view-parameter.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BeanParameterFieldsComponent,
    TabPanelDirective,
    FormsModule,
    TranslatePipe,
    HeaderComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    IonLabel,
    IonSegment,
    IonSegmentButton,
  ],
})
export class BeanListViewParameterComponent {
  protected readonly segment = signal<BeanParameterSegment>('general');
}
