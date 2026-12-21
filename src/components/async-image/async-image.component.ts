import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  resource,
} from '@angular/core';
import { SafeResourceUrl } from '@angular/platform-browser';

import { ThumbnailService } from '../../services/thumbnail/thumbnail.service';
import { UIFileHelper } from '../../services/uiFileHelper';

@Component({
  selector: 'async-image',
  templateUrl: './async-image.component.html',
  styleUrls: ['./async-image.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AsyncImageComponent {
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly thumbnailService = inject(ThumbnailService);

  public readonly filePath = input<string | undefined>();
  /** Loads a cached 256 px thumbnail instead of the full original (for list tiles). */
  public readonly thumbnail = input(false, { transform: booleanAttribute });

  /** The address of the photo; nothing while it loads or when it cannot be read. */
  protected readonly src = resource({
    params: () => {
      const path = this.filePath();
      return path ? { path, thumbnail: this.thumbnail() } : undefined;
    },
    loader: ({ params }) => this.imageSrc(params.path, params.thumbnail),
  });
  /** The image did not load from its address; reset with the next path. */
  protected readonly failed = linkedSignal({
    source: this.filePath,
    computation: () => false,
  });
  protected readonly shown = computed(() =>
    this.failed() ? undefined : this.src.value(),
  );
  /**
   * The photo has no file to show: it cannot be read, has no address (the
   * web build) or does not load. False while it loads, so no placeholder
   * flashes up.
   */
  public readonly missing = computed(
    () =>
      !!this.filePath() &&
      (this.failed() ||
        (this.src.status() === 'resolved' && !this.src.value())),
  );

  private async imageSrc(
    filePath: string,
    useThumbnail: boolean,
  ): Promise<SafeResourceUrl | undefined> {
    if (filePath.startsWith('http')) {
      return filePath;
    }
    if (useThumbnail) {
      return this.thumbnailService.getThumbnailSrc(filePath);
    }
    try {
      return await this.uiFileHelper.getInternalFileSrc(filePath);
    } catch {
      // Logged by the file helper; a missing photo is left out.
      return undefined;
    }
  }
}
