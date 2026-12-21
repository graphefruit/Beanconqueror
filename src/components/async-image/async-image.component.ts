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

  /** Set when the thumbnail of this photo could not be shown. */
  private readonly thumbnailFailed = linkedSignal({
    source: this.filePath,
    computation: () => false,
  });

  // Only list tiles wait until they near the screen; a swiper shows its
  // photos as they are swiped in.
  protected readonly loading = computed(() =>
    this.thumbnail() ? 'lazy' : null,
  );

  /** The address of the photo; nothing while it loads or when it cannot be read. */
  protected readonly src = resource({
    params: () => {
      const path = this.filePath();
      return path
        ? { path, thumbnail: this.thumbnail() && !this.thumbnailFailed() }
        : undefined;
    },
    loader: ({ params, abortSignal }) =>
      this.imageSrc(params.path, params.thumbnail, abortSignal),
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

  /**
   * A broken thumbnail is dropped from the cache and the original shown;
   * an original that does not load counts as missing.
   */
  protected imageFailed(): void {
    const path = this.filePath();
    if (path && this.thumbnail() && !this.thumbnailFailed()) {
      this.thumbnailFailed.set(true);
      void this.thumbnailService.deleteThumbnail(path);
      return;
    }
    this.failed.set(true);
  }

  private async imageSrc(
    filePath: string,
    useThumbnail: boolean,
    abortSignal: AbortSignal,
  ): Promise<SafeResourceUrl | undefined> {
    if (filePath.startsWith('http')) {
      return filePath;
    }
    if (useThumbnail) {
      return this.thumbnailService.getThumbnailSrc(filePath, abortSignal);
    }
    try {
      return await this.uiFileHelper.getInternalFileSrc(filePath);
    } catch {
      // Logged by the file helper; a missing photo is left out.
      return undefined;
    }
  }
}
