import { provideHttpClient } from '@angular/common/http';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, RouteReuseStrategy } from '@angular/router';
import { AppComponent } from './app/app.component';
import { PortalRouteReuse, routes } from './app/app.routes';

bootstrapApplication(AppComponent, { providers: [provideHttpClient(), provideRouter(routes), { provide: RouteReuseStrategy, useClass: PortalRouteReuse }] })
  .catch(error => console.error(error));
