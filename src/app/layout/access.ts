import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { Portal } from '../core/session';
import { IconComponent } from '../shared/icon';

@Component({
  standalone: true, imports: [CommonModule, IconComponent],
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
        <p *ngIf="portal.error" class="error" role="alert">{{portal.error}}</p>
        <ng-container *ngIf="!portal.busy && !portal.session">
          <h2>{{portal.expired ? 'Sua sessão expirou' : 'Acesse o portal'}}</h2>
          <p>Use sua conta institucional para acessar a fila e os atendimentos da sua unidade.</p>
          <button class="primary" (click)="portal.login()"><app-icon name="lock"/>{{portal.expired ? 'Entrar novamente' : 'Entrar com conta institucional'}}</button>
          <div class="demo-access" *ngIf="portal.config?.demo">
            <h3>Demonstração</h3>
            <p>Explore o fluxo com dados sintéticos.</p>
            <div class="inline"><button (click)="portal.startDemo('CLINICIAN')">Equipe assistencial</button><button (click)="portal.startDemo('ADMIN')">Administração</button></div>
          </div>
        </ng-container>
        <ng-container *ngIf="!portal.busy && !portal.changingUnit && portal.session">
          <h2>{{portal.session.units.length ? 'Selecionar unidade' : 'Acesso à unidade'}}</h2>
          <p *ngIf="!portal.session.units.length">Solicite à administração da unidade a ativação do seu vínculo institucional.</p>
          <div class="stack">
            <button class="unit-option" *ngFor="let unit of portal.session.units" (click)="portal.selectUnit(unit)">
              <app-icon name="building"/><span>{{unit.name}}<small>{{unit.role === 'ADMIN' ? 'Administração' : 'Equipe assistencial'}}</small></span><app-icon name="chevron"/>
            </button>
          </div>
          <button class="subtle" (click)="portal.logout()"><app-icon name="logout"/>Sair</button>
        </ng-container>
      </div>
    </section>
  `
})
export class AccessComponent { constructor(public portal: Portal) {} }
