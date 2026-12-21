import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  model,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';

import { IonButton, IonContent, IonFooter, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { shareOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { ShareService } from '../../services/shareService/share-service.service';
import { SHARE_PALETTES, SharePalette } from '../brew-share/share-palettes';
import { chooseByKey } from '../ui/radio-keys/radio-keys';
import { SheetHeadComponent } from '../ui/sheet-head/sheet-head.component';
import { closeSheet } from '../ui/sheet/open-sheet';

/** Width of the shared picture; 9:16 gives 1080 × 1920, 4:5 1080 × 1350. */
export const SHARE_IMAGE_WIDTH = 1080;
/** Width the picture is laid out at before it is scaled to the preview. */
const STAGE_WIDTH = 360;

/**
 * The sheet a brew or a bean is shared from: on top what goes into the
 * picture (the switches the page puts in `[share-top]`), then the colour,
 * then the picture itself, which is what is shared; "Share" in a fixed foot.
 * The page puts the content of the card in; frame and brand are drawn here.
 * Shared, the sheet closes; cancelled, it stays without a word; failed, a
 * sentence above "Share" says so and the focus stays on it.
 */
@Component({
  selector: 'app-share-sheet',
  templateUrl: './share-sheet.component.html',
  styleUrl: './share-sheet.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonContent,
    IonFooter,
    IonButton,
    IonIcon,
    SheetHeadComponent,
  ],
})
export class ShareSheetComponent {
  private readonly shareService = inject(ShareService);

  public readonly title = input.required<string>();
  /** What a screen reader reads for the picture. */
  public readonly description = input.required<string>();
  public readonly palette = model.required<SharePalette>();
  /** 9:16, as a graph wants the height; else 4:5. */
  public readonly tall = input(false);
  /** Neither graph nor photo: the content a step larger and centred. */
  public readonly plain = input(false);
  /** False while a part of the picture is still drawn, which would be missing. */
  public readonly ready = input(true);
  /** The tablet dialog: the picture beside the controls. */
  public readonly wide = input(false);

  protected readonly palettes = SHARE_PALETTES;
  protected readonly sharing = signal(false);
  protected readonly failed = signal(false);
  protected readonly busy = computed(() => this.sharing() || !this.ready());
  protected readonly chosenAt = computed(() =>
    this.palettes.indexOf(this.palette()),
  );

  private readonly picture =
    viewChild.required<ElementRef<HTMLElement>>('picture');
  private readonly swatches = viewChildren<ElementRef<HTMLElement>>('swatch');
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly scale = signal(1);
  protected readonly transform = computed(() => `scale(${this.scale()})`);
  protected readonly boxHeight = signal<number | undefined>(undefined);

  public constructor() {
    addIcons({ shareOutline });
    const fit = new ResizeObserver(() => this.fit());
    inject(DestroyRef).onDestroy(() => fit.disconnect());
    afterNextRender(() => {
      fit.observe(this.box().nativeElement);
      fit.observe(this.stage().nativeElement);
    });
  }

  /** Scales the picture to the width of the preview, which takes its height. */
  private fit(): void {
    const scale = this.box().nativeElement.clientWidth / STAGE_WIDTH;
    if (scale > 0) {
      this.scale.set(scale);
      this.boxHeight.set(this.stage().nativeElement.offsetHeight * scale);
    }
  }

  protected choose(palette: SharePalette): void {
    this.palette.set(palette);
  }

  protected onKey(event: KeyboardEvent): void {
    chooseByKey(
      event,
      this.chosenAt(),
      this.palettes,
      (palette) => this.choose(palette),
      this.swatches(),
    );
  }

  protected async share(event: Event): Promise<void> {
    if (this.busy()) {
      return;
    }
    const button = event.currentTarget;
    this.sharing.set(true);
    this.failed.set(false);
    try {
      const outcome = await this.shareService.shareElementAsImage(
        this.picture().nativeElement,
        SHARE_IMAGE_WIDTH,
      );
      if (outcome === 'shared') {
        await closeSheet(button, undefined, 'shared');
      }
      this.failed.set(outcome === 'failed');
    } finally {
      this.sharing.set(false);
    }
  }

  protected close(from: EventTarget | null): void {
    void closeSheet(from);
  }
}
