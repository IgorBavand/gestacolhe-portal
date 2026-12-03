import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { Portal } from '../../core/session';
import { IconComponent } from '../../shared/icon';
import { downloadPrescription, Prescription } from './prescription-pdf';

@Component({
  selector: 'app-prescription-downloads',
  standalone: true,
  imports: [CommonModule, IconComponent],
  template: `
    <p *ngIf="error" class="error" role="alert">{{error}}</p>
    <div class="record-row" *ngFor="let item of prescriptions; trackBy: trackPrescription">
      <div><strong>{{medicineNames(item)}}</strong>
        <small>{{item.issuedAt | date:'dd/MM/yyyy, HH:mm'}} · {{item.medications.length}} {{item.medications.length === 1 ? 'medicamento' : 'medicamentos'}}</small>
      </div>
      <button type="button" [disabled]="!!downloading" (click)="download(item)"
        [attr.aria-label]="'Baixar PDF de ' + medicineNames(item)">
        <app-icon name="download"/> {{downloading === item.id ? 'Baixando…' : 'Baixar PDF'}}
      </button>
    </div>
  `
})
export class PrescriptionDownloadsComponent {
  @Input() prescriptions: Prescription[] = [];
  @Input() path = '';
  downloading?: string;
  error = '';
  constructor(private portal: Portal) {}
  trackPrescription(_index: number, item: Prescription) { return item.id; }
  medicineNames(item: Prescription) { return item.medications.map(medication => medication.medicine).join(', '); }

  async download(item: Prescription) {
    if (this.downloading) return;
    this.downloading = item.id;
    this.error = '';
    try {
      await downloadPrescription(this.portal, this.path, item.id);
    } catch {
      this.error = 'Não foi possível baixar o PDF. Tente novamente.';
    } finally {
      this.downloading = undefined;
    }
  }
}
