import { IVisualizer } from '../../interfaces/visualizer/iVisualizer';
import { Bean } from '../bean/bean';
import BaristamodeBrew from '../brew/baristamodeBrew';
import { Brew } from '../brew/brew';
import { BrewFlow } from '../brew/brewFlow';
import { Mill } from '../mill/mill';
import { Preparation } from '../preparation/preparation';
import { Water } from '../water/water';
import { BeanVisualizer } from './beanVisualizer';
import { BrewVisualizer } from './brewVisualizer';
import { MillVisualizer } from './millVisualizer';
import { PreparationVisualizer } from './preparationVisualizer';
import { WaterVisualizer } from './waterVisualizer';

export class Visualizer implements IVisualizer {
  public bean: BeanVisualizer;
  public brew: BrewVisualizer;
  public mill: MillVisualizer;
  public preparation: PreparationVisualizer;
  public water: WaterVisualizer;

  public brewFlow: BrewFlow;
  public application: string;
  public visualizerId: string;

  constructor() {
    this.application = 'BEANCONQUEROR';
    this.bean = new BeanVisualizer();
    this.brew = new BrewVisualizer();
    this.mill = new MillVisualizer();
    this.preparation = new PreparationVisualizer();
    this.water = new WaterVisualizer();
    this.brewFlow = new BrewFlow();
    this.visualizerId = '';
  }

  public mapBrew(brew: Brew | BaristamodeBrew) {
    Object.keys(this.brew).map((_key) => {
      if (brew.hasOwnProperty(_key)) {
        // We added this, because we have one key - the "EY" field, which is not existing on the normal brew one.
        this.brew[_key] = brew[_key];
      } else {
        // This should be the EY key ;)
      }
    });
    // visualizer.coffee reads only the time of the shot from config. The
    // rest would name the brew and the device, and a copy keeps the brew
    // itself from being changed through the upload data.
    this.brew.config = { unix_timestamp: brew.config.unix_timestamp };
    // Visualizer keeps name and empty weight of the vessel with the brew.
    const vessel = brew instanceof Brew ? brew.getVessel() : undefined;
    this.brew.vessel_name = vessel?.name ?? '';
    this.brew.vessel_weight = vessel?.weight ?? 0;
  }
  public mapBean(bean: Bean) {
    Object.keys(this.bean).map((_key) => {
      this.bean[_key] = bean[_key];
    });
  }
  /** The shares of several beans, at the end of the note of the brew. */
  public mapBeanShares(sharesText: string) {
    if (sharesText !== '') {
      this.brew.note = this.brew.note
        ? `${this.brew.note}\n${sharesText}`
        : sharesText;
    }
  }
  /**
   * Visualizer has no field for burrs: they follow the name in brackets,
   * "DF64 Gen 2 (SSP MP)", when the brew shows them (`shownBurrName`).
   */
  public mapMill(mill: Mill, burrName = '') {
    Object.keys(this.mill).map((_key) => {
      this.mill[_key] = mill[_key];
    });
    if (burrName !== '') {
      this.mill.name = `${mill.name} (${burrName})`;
    }
  }
  public mapPreparation(preparation: Preparation) {
    Object.keys(this.preparation).map((_key) => {
      this.preparation[_key] = preparation[_key];
    });
  }
  public mapWater(water: Water) {
    Object.keys(this.water).map((_key) => {
      this.water[_key] = water[_key];
    });
  }
}
