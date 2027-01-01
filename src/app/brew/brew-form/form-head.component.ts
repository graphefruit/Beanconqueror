import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { addIcons } from 'ionicons';
import { closeOutline, ellipsisHorizontal } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { HeadSaveComponent } from '../../../components/ui/head-save/head-save.component';
import type { SaveProgress } from '../../../interfaces/brew/brew-bar';
import { FormLineComponent } from './form-line.component';
import type { HeadLine } from './head-line';
import type { Told } from './told';

/** The title row of the form: ✕, title and the line below it, "Save" and "…". */
@Component({
  selector: 'app-form-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The plate below ends the head with its line.
  host: { class: 'bq-head-goes-on' },
  imports: [
    FormLineComponent,
    HeadSaveComponent,
    HeaderButtonComponent,
    HeaderComponent,
    TranslatePipe,
  ],
  styles: `
    /* The title row keeps to the column of the form; narrow, its edge comes nearer. */
    app-header {
      --bq-head-edge: max(var(--bq-gutter), (100% - var(--bq-brew-column)) / 2);
      --bq-head-edge-narrow: max(
        var(--bq-space-3),
        (100% - var(--bq-brew-column)) / 2
      );
    }
  `,
  template: `
    <app-header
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
        <app-head-save
          header-slot="end"
          [busy]="progress() === 'runs'"
          [done]="progress() === 'done'"
          (save)="told.emit({ do: 'save' })"
        />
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
    addIcons({ closeOutline, ellipsisHorizontal });
  }
}
