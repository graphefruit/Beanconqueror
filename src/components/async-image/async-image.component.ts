import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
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
