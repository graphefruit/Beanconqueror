import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { ThumbComponent } from '../thumb/thumb.component';

/**
 * The picture at the start of the head of a detail (`bqLead` of `app-detail-head`): the
 * first photo as a button that opens all of them, with how many there are, else the
 * drawing. Where the head has no room for a picture, the same button stands as a word
 * below it (`word`, in the place `bqBelow`).
 */
@Component({
  selector: 'app-detail-photo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, ThumbComponent],
  styles: `
    :host {
      display: block;
    }

    button {
      position: relative;
      display: block;
      padding: 0;
      border: 0;
      background: none;
      cursor: pointer;

      &:focus-visible {
        outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
        outline-offset: var(--bq-focus-ring-offset);
      }
    }

    .photo {
      border-radius: var(--bq-radius-tile);
    }

    .count {
      position: absolute;
      inset-block-end: var(--bq-space-1);
      inset-inline-end: var(--bq-space-1);
      padding: calc(var(--bq-space-1) / 4) calc(var(--bq-space-1) * 1.5);
      border-radius: var(--bq-radius-control);
      background: var(--bq-head);
      color: var(--bq-head-text);
      font-size: 0.75rem;
      font-weight: 600;
      line-height: var(--bq-leading-caption);
      font-variant-numeric: tabular-nums;

      &::before {
        content: attr(data-text);
      }
    }

    .photos {
      min-width: var(--bq-touch-target);
      min-height: var(--bq-touch-target);
      text-align: start;
      color: var(--bq-text-primary);
      font: inherit;
      font-size: var(--bq-type-group);
      font-weight: 600;
      text-decoration: underline;
      text-underline-offset: 3px;
    }
  `,
  template: `
    @if (word()) {
      <button
        type="button"
        class="photos"
        [attr.aria-label]="label()"
        (click)="opened.emit()"
      >
        {{ 'PHOTOS' | translate }}
      </button>
    } @else if (first(); as path) {
      <button
        type="button"
        class="photo"
        [attr.aria-label]="label()"
        (click)="opened.emit()"
      >
        <app-thumb
          size="head"
          [icon]="icon()"
          [image]="image()"
          [photo]="path"
        />
        @if (photos().length > 1) {
          <!-- No text of the button, whose name says it in words. -->
          <span
            class="count"
            [attr.data-text]="'1 / ' + photos().length"
          ></span>
        }
      </button>
    } @else {
      <app-thumb size="head" [icon]="icon()" [image]="image()" />
    }
  `,
})
export class DetailPhotoComponent {
  /** The drawing where there is no photo. */
  public readonly icon = input('');
  /** A picture that comes with the app over the drawing. */
  public readonly image = input<string | undefined>(undefined);
  /** The paths of the photos. */
  public readonly photos = input<readonly string[]>([]);
  /** What the button says, translated: whose photos it opens. */
  public readonly label = input('');
  /** The word in place of the picture. */
  public readonly word = input(false);
  /** The photos were asked for. */
  public readonly opened = output<void>();

  protected readonly first = computed(() => this.photos()[0]);
}
