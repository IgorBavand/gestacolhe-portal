import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { Portal } from './core/session';

const guard = (allowed: (portal: Portal) => boolean): CanActivateFn => () => {
  const portal = inject(Portal);
  return (portal.unit && allowed(portal)) || inject(Router).parseUrl(portal.unit ? '/fila' : '/');
};

export const routes: Routes = [
  { path: '', pathMatch: 'full', loadComponent: () => import('./layout/access').then(m => m.AccessComponent) },
  { path: 'fila', canActivate: [guard(() => true)], loadComponent: () => import('./features/queue/queue').then(m => m.QueueComponent) },
  { path: 'pacientes', canActivate: [guard(() => true)], loadComponent: () => import('./features/patients/patients').then(m => m.PatientsComponent) },
  { path: 'atendimento', canActivate: [guard(p => p.clinician && !!p.selectedEncounter)], loadComponent: () => import('./features/encounters/encounter').then(m => m.EncounterComponent) },
  { path: 'equipe', canActivate: [guard(p => p.admin)], loadComponent: () => import('./features/staff/staff').then(m => m.StaffComponent) },
  { path: '**', redirectTo: '' }
];
