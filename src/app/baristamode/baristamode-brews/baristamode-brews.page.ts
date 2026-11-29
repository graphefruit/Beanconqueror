import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';

import { IonBackButton, IonContent, IonHeader, IonIcon } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { BaristamodeBrewInformationComponent } from '../../../components/baristamode-brew-information/baristamode-brew-information.component';
import { HeaderComponent } from '../../../components/header/header.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../../components/virtual-list/virtual-list.component';
import { IBaristamodeBrew } from '../../../interfaces/brew/iBaristamodeBrew';
import { shotsNewestFirst } from '../../../stores/baristamode/baristamode-brew-rules';
import { BaristamodeBrewStore } from '../../../stores/baristamode/baristamode-brew.store';
import { DeepReadonly } from '../../../stores/core/read-only';

type ShotEntry = DeepReadonly<IBaristamodeBrew>;

@Component({
  selector: 'app-baristamode-brews',
  templateUrl: './baristamode-brews.page.html',
  styleUrls: ['./baristamode-brews.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    VirtualListComponent,
    VirtualRowDirective,
    BaristamodeBrewInformationComponent,
    TranslatePipe,
    IonHeader,
    IonBackButton,
    IonContent,
    IonIcon,
    HeaderComponent,
  ],
})
export class BaristamodeBrewsPage {
  private readonly store = inject(BaristamodeBrewStore);

  public readonly shots = computed(() =>
    shotsNewestFirst(this.store.entries()),
  );
  public readonly shotKey = (shot: ShotEntry): string => shot.config.uuid;
}

export default BaristamodeBrewsPage;
