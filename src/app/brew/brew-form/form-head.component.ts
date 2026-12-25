import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonButton, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  checkmarkOutline,
  closeOutline,
  ellipsisHorizontal,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import type { SaveProgress } from '../../../interfaces/brew/brew-bar';
import { FormLineComponent } from './form-line.component';
import type { HeadLine } from './head-line';
import type { Told } from './told';

/** The title row of the form: ✕, title and the line below it, "Save" and "…". */
@Component({
  selector: 'app-form-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormLineComponent,
    HeaderButtonComponent,
    HeaderComponent,
    IonButton,
    IonIcon,
    TranslatePipe,
  ],
  styleUrl: './form-head.component.scss',
  template: `
    <app-header
      dark
      start
      titleId="brew-form-title"
      [title]="title()"
      [rolled]="rolled()"
    >
      <app-header-button
        header-slot="start"
        icon="close-outline"
        buttonClass=""
        [ariaLabel]="'CLOSE' | translate"
        (clicked)="told.emit({ do: 'close' })"
      />
      <app-form-line header-line [line]="line()" (told)="told.emit($event)" />
      @if (saves()) {
        <ion-button
          header-slot="end"
          fill="clear"
          class="head-save"
          [class.saves]="progress() === 'runs'"
          (click)="told.emit({ do: 'save' })"
        >
          <span class="key" [class.saved]="progress() === 'done'">
            <span class="word">{{ 'SAVE' | translate }}</span>
            @if (progress() === 'done') {
              <ion-icon
                class="tick"
                name="checkmark-outline"
                aria-hidden="true"
              />
            }
          </span>
        </ion-button>
      }
      <app-header-button
        header-slot="end"
        icon="ellipsis-horizontal"
        buttonClass=""
        hasPopup="dialog"
        [ariaLabel]="'A11Y.BREW_OPTIONS' | translate"
        (clicked)="told.emit({ do: 'open', sheet: 'menu' })"
      />
    </app-header>
  `,
})
export class FormHeadComponent {
  public readonly title = input.required<string>();
  public readonly line = input<HeadLine>({});
  /** Whether the plate has rolled away; undefined where it never does. */
  public readonly rolled = input<boolean>();
  /** "Save" stands here until the brew begins; then the bar has it. */
  public readonly saves = input(false);
  /** What has come of a tap on it. */
  public readonly progress = input<SaveProgress>();
  public readonly told = output<Told>();

  public constructor() {
    addIcons({ checkmarkOutline, closeOutline, ellipsisHorizontal });
  }
}
