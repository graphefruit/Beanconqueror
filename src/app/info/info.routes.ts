import { Routes } from '@angular/router';

import { AboutComponent } from './about/about.component';
import { ContactComponent } from './contact/contact.component';
import { CookieComponent } from './cookie/cookie.component';
import { ImpressumComponent } from './impressum/impressum.component';
import { LicencesComponent } from './licences/licences.component';
import { LogViewComponent } from './log/log-view/log-view.component';
import { LogComponent } from './log/log.component';
import { PrivacyComponent } from './privacy/privacy.component';
import { TermsComponent } from './terms/terms.component';
import { WhatsNewPageComponent } from './whats-new/whats-new.page';

export const routes: Routes = [
  // The links are the group Info & help of the settings.
  { path: '', redirectTo: '/home/profile/settings/info', pathMatch: 'full' },
  { path: 'contact', component: ContactComponent },
  {
    path: 'about',
    component: AboutComponent,
  },
  { path: 'whats-new', component: WhatsNewPageComponent },
  {
    path: 'licences',
    component: LicencesComponent,
  },
  {
    path: 'privacy',
    component: PrivacyComponent,
  },
  {
    path: 'terms',
    component: TermsComponent,
  },
  {
    path: 'logs',
    component: LogComponent,
  },
  { path: 'logs/view', component: LogViewComponent },
  {
    path: 'impressum',
    component: ImpressumComponent,
  },
  {
    path: 'cookie',
    component: CookieComponent,
  },
];

export default routes;
