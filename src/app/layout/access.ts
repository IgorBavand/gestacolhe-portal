import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterModule } from '@angular/router';
import { Portal } from '../core/session';
import { IconComponent } from '../shared/icon';

@Component({
  standalone: true, imports: [CommonModule, IconComponent, RouterModule],
  template: `
    <section class="access">
      <div class="access-brand">
        <span class="brand-mark"><app-icon name="brand"/></span>
        <p class="brand-name">Gestacolhe</p>
        <h1>Acolhimento<br>obstétrico</h1>
        <p>Portal da equipe de atendimento</p>
      </div>
      <div class="access-panel">
        <p *ngIf="portal.busy || portal.changingUnit" role="status">Carregando acesso…</p>
        <div *ngIf="portal.error" class="error" role="alert">
          {{portal.error}}
          <div *ngIf="portal.unlinkedAccountLabel">Conta autenticada <strong>{{portal.unlinkedAccountLabel}}</strong></div>
        </div>
        <ng-container *ngIf="!portal.busy && !portal.session && !portal.patientUnits">
          <h2>{{portal.expired ? 'Sua sessão expirou' : 'Acesse o portal'}}</h2>
          <p>Use sua conta institucional para acessar sua unidade ou entrar como paciente para atendimento por vídeo.</p>
          <button class="primary" (click)="portal.login()"><app-icon name="lock"/>{{portal.expired && !portal.patientDestination ? 'Entrar novamente como profissional' : 'Entrar com conta institucional'}}</button>
          <button type="button" (click)="portal.login(true)"><app-icon name="users"/>{{portal.patientAccountUnlinked ? 'Trocar conta' : portal.expired && portal.patientDestination ? 'Entrar novamente como paciente' : 'Entrar como paciente'}}</button>
          <div class="demo-access" *ngIf="portal.config?.demo">
            <h3>Demonstração</h3>
            <p>Explore o fluxo com dados sintéticos.</p>
            <div class="inline"><button (click)="portal.startDemo('CLINICIAN')">Equipe assistencial</button><button (click)="portal.startDemo('ADMIN')">Administração</button></div>
          </div>
        </ng-container>
        <ng-container *ngIf="!portal.busy && portal.patientUnits">
          <h2>Seu acesso de paciente está ativo</h2>
          <a class="button" routerLink="/teleatendimento/paciente">Abrir teleatendimento</a>
          <button type="button" (click)="portal.logout()">Sair</button>
        </ng-container>
        <ng-container *ngIf="!portal.busy && !portal.changingUnit && portal.session">
          <h2>{{portal.session.units.length ? 'Selecionar unidade' : 'Acesso à unidade'}}</h2>
          <p *ngIf="!portal.session.units.length">Solicite à administração da unidade a ativação do seu vínculo institucional.</p>
          <div class="stack">
            <button class="unit-option" *ngFor="let unit of portal.session.units" (click)="portal.selectUnit(unit)">
              <app-icon name="building"/><span>{{unit.name}}<small>{{unit.role === 'ADMIN' ? 'Administração' : unit.canProvideTelecare ? 'Teleatendimento médico' : 'Equipe assistencial'}}</small></span><app-icon name="chevron"/>
            </button>
          </div>
          <button class="subtle" (click)="portal.logout()"><app-icon name="logout"/>Sair</button>
        </ng-container>
      </div>
    </section>
  `
})
export class AccessComponent {
  constructor(public portal: Portal) {}
}
