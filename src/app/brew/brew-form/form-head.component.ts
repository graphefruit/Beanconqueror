import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonButton } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline, ellipsisHorizontal } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HeadLineComponent } from '../../../components/header/head-line.component';
import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import type { HeadLine } from './head-line';
import type { Told } from './told';

/** The title row of the form: ✕, title and the line below it, "Save" and "…". */
@Component({
  selector: 'app-form-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HeaderButtonComponent,
    HeaderComponent,
    HeadLineComponent,
    IonButton,
    TranslatePipe,
  ],
  template: `
    <app-header
      dark
      start
      titleId="brew-form-title"
      [title]="title()"
      [subtitle]="line().leadsTo ? '' : words()"
      [rolled]="rolled()"
    >
      <app-header-button
        header-slot="start"
        icon="close-outline"
        buttonClass=""
        [ariaLabel]="'CLOSE' | translate"
        (clicked)="told.emit({ do: 'close' })"
      />
      @if (line().leadsTo; as leadsTo) {
        <app-head-line
          header-line
          [opens]="leadsTo.do === 'open'"
          (pressed)="told.emit(leadsTo)"
          ><span [class.recording]="line().isRecording">{{
            words()
          }}</span></app-head-line
        >
      }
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
  styles: `
    .recording {
      font-weight: 600;
      color: var(--bq-text-primary);
    }

    .recording::before {
      content: '';
      display: inline-block;
      width: var(--bq-space-2);
      height: var(--bq-space-2);
      margin-inline-end: calc(var(--bq-space-1) * 1.75);
      border-radius: 50%;
      background: var(--bq-text-accent);
    }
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

  protected readonly words = computed(() => {
    const { text, without } = this.line();
    return [text, without].filter((part) => !!part).join(', ');
  });

  public constructor() {
    addIcons({ closeOutline, ellipsisHorizontal });
  }
}
