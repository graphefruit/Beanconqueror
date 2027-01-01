import { ModalController } from '@ionic/angular';

import { sheetFrame } from '../../../components/ui/sheet/open-sheet';
import { AppText } from '../../../interfaces/i18n/appText';
import { IGrindScale, IMill } from '../../../interfaces/mill/iMill';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  burrsOf,
  NewBurr,
  scaleChangeQuestion,
} from '../../../stores/mills/burr-rules';
import { grindScaleOf } from '../../../stores/mills/grind-scale';
import { scaleSummary } from '../../../stores/mills/mill-form-rules';
import {
  ANSWERED_ROLE,
  MillRebuiltSheetComponent,
  RebuiltChoice,
} from './mill-rebuilt-sheet.component';

export interface ScaleChange {
  readonly mill: DeepReadonly<IMill>;
  /** The stored brews of the grinder. */
  readonly brews: readonly unknown[];
  /** What the scale is to be. */
  readonly scale: IGrindScale;
  /** Whether the burrs so far have a name; asked for where they have none. */
  readonly hasBurrs?: boolean;
}

/**
 * "Rebuilt?" when the scale changed with brews made in it: the new burrs,
 * or null for none; undefined when it was cancelled, and nothing is saved.
 */
export async function askRebuilt(
  modalController: ModalController,
  {
    tablet,
    language,
    text,
  }: {
    readonly tablet: boolean;
    readonly language: string;
    readonly text: AppText;
  },
  { mill, brews, scale, hasBurrs = burrsOf(mill).length > 0 }: ScaleChange,
): Promise<NewBurr | null | undefined> {
  const question = scaleChangeQuestion(brews, mill, scale);
  if (!question.ask) {
    return null;
  }
  const old = scaleSummary(grindScaleOf(mill), language);
  const sheet = await modalController.create({
    component: MillRebuiltSheetComponent,
    cssClass: 'bq-sheet',
    ...sheetFrame(tablet),
    componentProps: {
      brews: question.brews,
      unfitting: question.unfitting,
      oldScale: text(old.key, old.params),
      askBaseName: !hasBurrs,
    },
  });
  await sheet.present();
  // After Ionic has given the focus back, so the scale can take it.
  const { data, role } = await sheet.onDidDismiss<RebuiltChoice>();
  if (role !== ANSWERED_ROLE || !data) {
    return undefined;
  }
  return data.rebuilt
    ? {
        uuid: crypto.randomUUID(),
        name: data.name,
        baseName: data.baseName,
        now: Math.floor(Date.now() / 1000),
      }
    : null;
}
