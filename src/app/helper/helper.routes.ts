import { Routes } from '@angular/router';

import { CalculatorPage } from './calculator/calculator.page';
import { HelperPage } from './helper.page';

export const routes: Routes = [
  { path: '', component: HelperPage },
  { path: 'brew-ratio', component: CalculatorPage, data: { kind: 'ratio' } },
  {
    path: 'water-hardness',
    component: CalculatorPage,
    data: { kind: 'hardness' },
  },
];

export default routes;
