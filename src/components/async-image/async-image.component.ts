import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  resource,
} from '@angular/core';
import { SafeResourceUrl } from '@angular/platform-browser';

import { UIFileHelper } from '../../services/uiFileHelper';

@Component({
  selector: 'async-image',
  templateUrl: './async-image.component.html',
  styleUrls: ['./async-image.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AsyncImageComponent {
  private readonly uiFileHelper = inject(UIFileHelper);

  public readonly filePath = input<string | undefined>();

  /** The address of the photo; nothing while it loads or when it cannot be read. */
  protected readonly src = resource({
    params: () => this.filePath() || undefined,
    loader: ({ params }) => this.imageSrc(params),
  });

  private async imageSrc(
    filePath: string,
  ): Promise<SafeResourceUrl | undefined> {
    if (filePath.startsWith('http')) {
      return filePath;
    }
    try {
      return await this.uiFileHelper.getInternalFileSrc(filePath);
    } catch {
      // Logged by the file helper; a missing photo is left out.
      return undefined;
    }
  }
}
