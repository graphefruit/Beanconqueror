import { ChangeDetectionStrategy, Component } from '@angular/core';

import { IonItem, IonList, IonToggle } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { SectionTitleComponent } from '../group/section-title.component';
import { SettingsEditor } from '../settings-editor';

@Component({
  selector: 'app-settings-haptic',
  templateUrl: './settings-haptic.component.html',
  styleUrl: './settings-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    ControlDescriptionDirective,
    SectionTitleComponent,
    IonItem,
    IonList,
    IonToggle,
  ],
})
export class SettingsHapticComponent {
  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
}
