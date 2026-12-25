import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonButton } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline, ellipsisHorizontal } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { FormLineComponent } from './form-line.component';
import { TITLE_ID, type HeadLine } from './head-line';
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
    TranslatePipe,
  ],
  template: `
    <app-header
      dark
      start
      [titleId]="titleId"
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
          (click)="told.emit({ do: 'save' })"
          >{{ 'SAVE' | translate }}</ion-button
        >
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
  public readonly told = output<Told>();
  protected readonly titleId = TITLE_ID;

  public constructor() {
    addIcons({ closeOutline, ellipsisHorizontal });
  }
}
