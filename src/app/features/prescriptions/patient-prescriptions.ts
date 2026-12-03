import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges, OnDestroy } from '@angular/core';
import { interval, Subscription } from 'rxjs';
import { Portal } from '../../core/session';
import { IconComponent } from '../../shared/icon';
import { PrescriptionDownloadsComponent } from './prescription-downloads';
import type { Prescription } from './prescription-pdf';

@Component({
  selector: 'app-patient-prescriptions',
  standalone: true,
  imports: [CommonModule, IconComponent, PrescriptionDownloadsComponent],
  template: `
    <button *ngIf="!live" type="button" [attr.aria-expanded]="expanded" (click)="toggle()">
      <app-icon name="prescription"/> {{expanded ? 'Ocultar receitas' : 'Ver receitas'}}
    </button>
    <ng-container *ngIf="expanded">
      <p *ngIf="loading" role="status">Carregando receitas…</p>
      <p *ngIf="error" class="error" role="alert">Não foi possível carregar as receitas.
        <button type="button" (click)="load()">Tentar novamente</button>
      </p>
      <p *ngIf="!loading && !error && !prescriptions.length">Nenhuma receita disponível.</p>
      <app-prescription-downloads [prescriptions]="prescriptions" [path]="path"/>
    </ng-container>
  `
})
export class PatientPrescriptionsComponent implements OnChanges, OnDestroy {
  @Input() unitId = '';
  @Input() consultationId = '';
  @Input() live = false;
  expanded = false;
  loading = false;
  error = false;
  prescriptions: Prescription[] = [];
  private request?: Subscription;
  private refreshTimer?: Subscription;
  get path() {
    return '/units/' + encodeURIComponent(this.unitId) + '/telecare/patient/' +
      encodeURIComponent(this.consultationId) + '/prescriptions';
  }

  constructor(private portal: Portal) {}

  ngOnChanges() {
    this.request?.unsubscribe();
    this.refreshTimer?.unsubscribe();
    this.expanded = false;
    this.loading = false;
    this.error = false;
    this.prescriptions = [];
    if (this.live && this.unitId && this.consultationId) {
      this.expanded = true;
      this.load();
      this.refreshTimer = interval(5000).subscribe(() => this.load(true));
    }
  }

  ngOnDestroy() {
    this.request?.unsubscribe();
    this.refreshTimer?.unsubscribe();
  }

  toggle() {
    this.expanded = !this.expanded;
    if (this.expanded) this.load();
    else this.request?.unsubscribe();
  }

  load(background = false) {
    if (this.request && !this.request.closed) return;
    if (!background) {
      this.loading = true;
      this.error = false;
    }
    this.request = this.portal.request<Prescription[]>('GET', this.path).subscribe({
      next: items => { this.prescriptions = items; this.loading = false; this.error = false; },
      error: () => { this.error = true; this.loading = false; }
    });
  }
}
