import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, BaseRouteReuseStrategy, CanActivateFn, CanDeactivateFn, Router, RouterStateSnapshot, Routes } from '@angular/router';
import { Injectable } from '@angular/core';
import { Portal } from './core/session';
import { uuidPattern } from './core/models';

const guard = (allowed: (portal: Portal) => boolean): CanActivateFn => (_route, state) => {
  const portal = inject(Portal);
  if (!portal.session) portal.rememberDestination(state.url);
  return (portal.unit && allowed(portal)) || inject(Router).parseUrl(portal.unit ? '/fila' : '/');
};

const encounterGuard: CanActivateFn = (route, state) => {
  const portal = inject(Portal);
  const router = inject(Router);
  const unit = portal.session?.units.find(item => item.id === route.paramMap.get('unitId'));
  if (!portal.session) {
    portal.rememberDestination(state.url);
    return router.parseUrl('/');
  }
  if (unit?.role !== 'CLINICIAN' || !new RegExp(`^${uuidPattern}$`).test(route.paramMap.get('encounterId') || '')) {
    portal.notice = 'Seu perfil não tem acesso a este atendimento.';
    return router.parseUrl(portal.unit ? '/fila' : '/');
  }
  if (portal.unit?.id !== unit.id) {
    portal.queueFilter = { status: 'WAITING', offset: 0 };
    portal.unit = unit;
  }
  return true;
};

const protectEdits: CanDeactivateFn<{ canLeave(): boolean | Promise<boolean> }> = component =>
  !inject(Portal).session || component.canLeave();

const encounterPath = 'unidades/:unitId/atendimentos/:encounterId';

@Injectable()
export class PortalRouteReuse extends BaseRouteReuseStrategy {
  override shouldReuseRoute(future: ActivatedRouteSnapshot, current: ActivatedRouteSnapshot) {
    if (!super.shouldReuseRoute(future, current)) return false;
    return future.routeConfig?.path !== encounterPath ||
      (future.params['unitId'] === current.params['unitId'] && future.params['encounterId'] === current.params['encounterId']);
  }
}

export const routes: Routes = [
  { path: '', pathMatch: 'full', loadComponent: () => import('./layout/access').then(m => m.AccessComponent) },
  { path: 'fila', canActivate: [guard(() => true)], loadComponent: () => import('./features/queue/queue').then(m => m.QueueComponent) },
  { path: 'pacientes', canActivate: [guard(() => true)], canDeactivate: [protectEdits], loadComponent: () => import('./features/patients/patients').then(m => m.PatientsComponent) },
  { path: encounterPath, canActivate: [encounterGuard], canDeactivate: [protectEdits], loadComponent: () => import('./features/encounters/encounter').then(m => m.EncounterComponent) },
  { path: 'equipe', canActivate: [guard(p => p.admin)], loadComponent: () => import('./features/staff/staff').then(m => m.StaffComponent) },
  { path: 'teleatendimento/medico', canDeactivate: [protectEdits], canActivate: [guard(p => !!p.unit?.canProvideTelecare && !p.demoActive)],
    data: { role: 'physician' }, loadComponent: () => import('./features/telecare/telecare').then(m => m.TelecareComponent) },
  { path: 'teleatendimento/paciente', canActivate: [(_route: ActivatedRouteSnapshot, state: RouterStateSnapshot) => {
    const portal = inject(Portal);
    if (portal.patientUnits) return true;
    portal.rememberDestination(state.url);
    return inject(Router).parseUrl('/');
  }], data: { role: 'patient' }, loadComponent: () => import('./features/telecare/telecare').then(m => m.TelecareComponent) },
  { path: '**', redirectTo: '' }
];
