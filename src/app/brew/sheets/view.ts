import { inject } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { openSheet } from '../../../components/ui/sheet/open-sheet';
import { appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { hasLiveCamera, LiveCamera } from '../brew-flow/live-camera';
import {
  LiveViewSheetComponent,
  type LiveViewControls,
} from '../brew-flow/live-view-sheet.component';
import { BrewFormChart } from '../brew-form/brew-form-chart';
import { BrewFormLive } from '../brew-form/brew-form-live';
import { BrewFormSheets } from '../brew-form/brew-form-sheets';
import type { SheetOpener } from './sheet-opener';

/** The lines of the live view, whether it shows more than its chart, and what it leaves out. */
export const open: SheetOpener = async ({ above }) => {
  const live = inject(BrewFormLive);
  const chart = inject(BrewFormChart);
  const sheets = inject(BrewFormSheets);
  const camera = cameraOfLiveView();
  const controls: LiveViewControls = {
    inBrew: true,
    more: live.more,
    curves: chart.curves,
    toggleCurve: (key) => chart.toggleCurve(key),
    graphOnly: live.graphOnly,
    setGraphOnly: (isOnly) => live.setGraphOnly(isOnly),
    chooseReference: () => void sheets.open('reference'),
    ...(camera && {
      camera: camera.isOn,
      toggleCamera: () => void camera.toggle(),
    }),
  };
  await openSheet(inject(ModalController), {
    component: LiveViewSheetComponent,
    props: { controls },
    tablet: inject(TabletLayoutService).tablet(),
    label: appText()('LIVE.VIEW'),
    flat: true,
    seeThrough: true,
    focus: 'title',
    above,
  });
};

/** One for the whole brew, made with the first tap that can lead to it. */
function cameraOfLiveView(): LiveCamera | undefined {
  const { camera } = inject(BrewFormLive);
  if (hasLiveCamera() && !camera()) {
    camera.set(new LiveCamera());
  }
  return camera();
}
