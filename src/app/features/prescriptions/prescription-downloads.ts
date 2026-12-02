import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { IconComponent } from '../../shared/icon';
import { downloadPrescription, Prescription } from './prescription-pdf';

@Component({
  selector: 'app-prescription-downloads',
  standalone: true,
  imports: [CommonModule, IconComponent],
  template: `
    <p *ngIf="error" class="error" role="alert">{{error}}</p>
    <div class="record-row" *ngFor="let item of prescriptions">
      <div><strong>{{item.medication.medicine}}</strong>
        <small>{{item.medication.strength}} · {{item.issuedAt | date:'dd/MM/yyyy, HH:mm'}}</small>
      </div>
      <button type="button" [disabled]="!!downloading" (click)="download(item)"
        [attr.aria-label]="'Baixar PDF de ' + item.medication.medicine">
        <app-icon name="download"/> {{downloading === item.id ? 'Gerando PDF…' : 'Baixar PDF'}}
      </button>
    </div>
  `
})
export class PrescriptionDownloadsComponent {
  @Input() prescriptions: Prescription[] = [];
  downloading?: string;
  error = '';

  async download(item: Prescription) {
    if (this.downloading) return;
    this.downloading = item.id;
    this.error = '';
    try {
      await downloadPrescription(item);
    } catch {
      this.error = 'Não foi possível gerar o PDF. Tente baixar novamente.';
    } finally {
      this.downloading = undefined;
    }
  }
}
