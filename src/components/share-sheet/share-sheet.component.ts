import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonFooter,
  IonIcon,
  IonItem,
  IonList,
  IonSpinner,
  IonToggle,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { informationCircleOutline, warningOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HeldKeyDirective } from '../../directive/held-key.directive';
import { ShareService } from '../../services/shareService/share-service.service';
import { SHARE_PALETTES, SharePalette } from '../brew-share/share-palettes';
import { chooseByKey } from '../ui/radio-keys/radio-keys';
import { addShareIcon, SHARE_ICON } from '../ui/share-icon';
import { SheetEdgeComponent } from '../ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../ui/sheet-head/sheet-head.component';
import { closeSheet } from '../ui/sheet/open-sheet';

/** Width of the shared picture; 9:16 gives 1080 × 1920, 4:5 1080 × 1350. */
export const SHARE_IMAGE_WIDTH = 1080;
/** Width the picture is laid out at before it is scaled to the preview. */
const STAGE_WIDTH = 360;

function lines(element: HTMLElement): number {
  return Math.round(
    element.offsetHeight / parseFloat(getComputedStyle(element).lineHeight),
  );
}

/**
 * Moves the column beside the name of a picture (rating, frozen id) below
 * the name, onto its edge, when the name beside it runs over or takes more
 * lines than below it. Measured, not guessed from its letters: the picture is
 * laid out at one width, so it holds for the image as well.
 */
export function fitShareHead(head: HTMLElement | null): void {
  const name = head?.querySelector<HTMLElement>('.share-bean');
  if (!head?.querySelector('.share-side') || !name) {
    return;
  }
  head.classList.remove('share-head-below');
  const beside = lines(name);
  const over = name.scrollWidth > name.clientWidth + 1;
  head.classList.add('share-head-below');
  if (!over && lines(name) >= beside) {
    head.classList.remove('share-head-below');
  }
}

/** A switch of what goes into the picture, e.g. "Show graph". */
export interface ShareSwitch {
  readonly key: string;
  readonly labelKey: string;
  readonly on: boolean;
}

/**
 * The sheet a brew or a bean is shared from: on top what goes into the
 * picture (`switches`, and a `notice` of a part that could not be drawn),
 * then the colour,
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
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeldKeyDirective,
    IonContent,
    IonFooter,
    IonButton,
    IonIcon,
    IonList,
    IonSpinner,
    IonItem,
    IonToggle,
    SheetEdgeComponent,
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
  public readonly switches = input<readonly ShareSwitch[]>([]);
  /** Key of a sentence above the switches, e.g. that the graph is missing. */
  public readonly notice = input<string | undefined>(undefined);
  public readonly switched = output<{ key: string; on: boolean }>();

  protected readonly palettes = SHARE_PALETTES;
  protected readonly shareIcon = SHARE_ICON;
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
    addIcons({ informationCircleOutline, warningOutline });
    addShareIcon();
    const fit = new ResizeObserver(() => this.fit());
    inject(DestroyRef).onDestroy(() => fit.disconnect());
    afterNextRender(() => {
      fit.observe(this.box().nativeElement);
      fit.observe(this.stage().nativeElement);
      // The name is measured once more in the font of the picture.
      void document.fonts?.ready.then(() => this.fitHead());
    });
    // Without graph or photo the head is a step larger.
    afterRenderEffect(() => {
      this.plain();
      this.fitHead();
    });
  }

  private fitHead(): void {
    fitShareHead(
      this.picture().nativeElement.querySelector<HTMLElement>('.share-head'),
    );
  }

  /** Scales the picture to the width of the preview, which takes its height. */
  private fit(): void {
    const scale = this.box().nativeElement.clientWidth / STAGE_WIDTH;
    if (scale > 0 && this.scale() !== scale) {
      // Laid out only once the sheet is shown; measured after this frame,
      // as a change of the head inside it would be seen too late.
      requestAnimationFrame(() => this.fitHead());
    }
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
    // Not switched off meanwhile: that would drop the focus to the page.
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
