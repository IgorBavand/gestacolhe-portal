import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges, OnDestroy, SimpleChanges } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subscription } from 'rxjs';
import { message, Portal } from '../../core/session';
import { IconComponent } from '../../shared/icon';
import { PrescriptionDownloadsComponent } from './prescription-downloads';
import type { PrescribedMedicine, Prescription } from './prescription-pdf';

interface PrescriptionDraft {
  version: number;
  medications: PrescribedMedicine[];
}

const fields = [
  { name: 'medicine', label: 'Medicamento', max: 120 },
  { name: 'strength', label: 'Apresentação ou concentração', max: 80 },
  { name: 'dose', label: 'Dose', max: 80 },
  { name: 'route', label: 'Via de administração', max: 80 },
  { name: 'frequency', label: 'Frequência', max: 80 },
  { name: 'duration', label: 'Duração do tratamento', max: 80 },
  { name: 'quantity', label: 'Quantidade a dispensar', max: 80 }
] as const;

@Component({
  selector: 'app-prescriptions',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, IconComponent, PrescriptionDownloadsComponent],
  template: `
    <section class="panel stack" *ngIf="canPrescribe">
      <h2>Receitar medicamento</h2>
      <p>Adicione os medicamentos ao rascunho da consulta. A paciente recebe um único PDF ao enviar a prescrição.</p>
      <p *ngIf="draftLoading" role="status">Carregando rascunho…</p>
      <form class="stack" [formGroup]="form" (ngSubmit)="addMedication()" *ngIf="draft">
        <fieldset class="stack" [disabled]="saving || draftLoading">
          <legend>Medicamento</legend>
          <div class="form-grid">
            <label *ngFor="let field of fields">{{field.label}}
              <input [formControlName]="field.name" [attr.maxlength]="field.max" required>
            </label>
          </div>
          <label>Orientações adicionais <small>Opcional</small>
            <textarea formControlName="instructions" rows="3" maxlength="400"></textarea>
          </label>
        </fieldset>
        <div class="inline">
          <button type="submit" [disabled]="saving || draftLoading || draftOutdated || form.invalid || draft.medications.length >= 20">Adicionar medicamento</button>
          <button *ngIf="form.dirty" type="button" [disabled]="saving" (click)="form.reset()">Limpar campos</button>
        </div>
      </form>
      <ng-container *ngIf="draft as current">
        <h3>Medicamentos da prescrição</h3>
        <p *ngIf="!current.medications.length">Nenhum medicamento adicionado.</p>
        <ol *ngIf="current.medications.length">
          <li class="record-row" *ngFor="let medication of current.medications; index as index">
            <div><strong>{{medication.medicine}}</strong>
              <small>{{medication.strength}} · {{medication.dose}} · {{medication.route}}</small>
              <small>{{medication.frequency}} · {{medication.duration}} · Quantidade {{medication.quantity}}</small>
              <small *ngIf="medication.instructions">{{medication.instructions}}</small>
            </div>
            <button type="button" [disabled]="saving || draftLoading || draftOutdated" (click)="removeMedication(index)"
              [attr.aria-label]="'Remover ' + medication.medicine" title="Remover medicamento">
              <app-icon name="trash"/>
            </button>
          </li>
        </ol>
        <p *ngIf="current.medications.length">O PDF fica disponível como cópia sem assinatura digital.</p>
        <div>
          <button type="button" class="primary" [disabled]="saving || draftLoading || draftOutdated || !current.medications.length || form.dirty"
            (click)="sendPrescription()">Enviar prescrição</button>
        </div>
        <small *ngIf="form.dirty && current.medications.length">Adicione o medicamento em edição ou limpe os campos antes de enviar.</small>
      </ng-container>
      <p *ngIf="notice" class="notice" role="status">{{notice}}</p>
      <div *ngIf="saveError" class="error" role="alert">{{saveError}}
        <button *ngIf="!draft || draftOutdated" type="button" [disabled]="draftLoading" (click)="loadDraft()">Atualizar rascunho</button>
      </div>
    </section>
    <section class="panel stack">
      <h2>Receitas deste atendimento</h2>
      <p *ngIf="loading" role="status">Carregando receitas…</p>
      <p *ngIf="loadError" class="error" role="alert">{{loadError}}
        <button type="button" (click)="load()">Tentar novamente</button>
      </p>
      <p *ngIf="!loading && !loadError && !prescriptions.length">Nenhuma receita registrada.</p>
      <app-prescription-downloads [prescriptions]="prescriptions" [path]="downloadPath"/>
    </section>
  `
})
export class PrescriptionsComponent implements OnChanges, OnDestroy {
  @Input() path = '';
  @Input() canPrescribe = false;
  get downloadPath() { return this.portal.unitPath + this.path + '/prescriptions'; }
  readonly fields = fields;
  readonly form = this.fb.nonNullable.group({
    medicine: ['', Validators.required], strength: ['', Validators.required], dose: ['', Validators.required],
    route: ['', Validators.required], frequency: ['', Validators.required], duration: ['', Validators.required],
    quantity: ['', Validators.required], instructions: ['']
  });
  prescriptions: Prescription[] = [];
  draft?: PrescriptionDraft;
  draftLoading = false;
  draftOutdated = false;
  loading = false;
  saving = false;
  loadError = '';
  saveError = '';
  notice = '';
  private listRequest?: Subscription;
  private draftRequest?: Subscription;
  private saveRequest?: Subscription;
  private attempt?: { key: string; version: number };

  constructor(private fb: FormBuilder, private portal: Portal) {}
  ngOnChanges(changes: SimpleChanges) {
    if (changes['path']) this.load();
    if (this.canPrescribe && (changes['path'] || changes['canPrescribe'])) this.loadDraft();
  }
  ngOnDestroy() {
    this.listRequest?.unsubscribe();
    this.draftRequest?.unsubscribe();
    this.saveRequest?.unsubscribe();
  }

  load() {
    this.listRequest?.unsubscribe();
    this.loading = true;
    this.loadError = '';
    this.listRequest = this.portal.records<Prescription[]>('GET', this.path + '/prescriptions').subscribe({
      next: items => { this.prescriptions = items; this.loading = false; },
      error: error => { this.loadError = message(error); this.loading = false; }
    });
  }

  loadDraft() {
    this.draftRequest?.unsubscribe();
    this.draftLoading = true;
    this.saveError = '';
    this.draftRequest = this.portal.records<PrescriptionDraft>('GET', this.path + '/prescriptions/draft').subscribe({
      next: draft => { this.draft = draft; this.draftLoading = false; this.draftOutdated = false; },
      error: error => { this.saveError = message(error); this.draftLoading = false; }
    });
  }

  addMedication() {
    if (this.saving || this.draftLoading || this.form.invalid || !this.canPrescribe ||
        !this.draft || this.draft.medications.length >= 20) return;
    const medication: PrescribedMedicine = this.form.getRawValue();
    for (const field of fields) medication[field.name] = medication[field.name].trim();
    medication.instructions = medication.instructions.trim();
    if (fields.some(field => !medication[field.name])) {
      this.saveError = 'Preencha todos os campos obrigatórios.';
      return;
    }
    this.saveDraft([...this.draft.medications, medication], true);
  }

  removeMedication(index: number) {
    if (this.saving || this.draftLoading || !this.canPrescribe || !this.draft) return;
    this.saveDraft(this.draft.medications.filter((_item, position) => position !== index));
  }

  private saveDraft(medications: PrescribedMedicine[], clearForm = false) {
    if (!this.draft || this.draftOutdated) return;
    this.saving = true;
    this.saveError = '';
    this.notice = '';
    this.saveRequest = this.portal.records<PrescriptionDraft>('PUT', this.path + '/prescriptions/draft', {
      version: this.draft.version, medications
    }).subscribe({
      next: draft => {
        this.draft = draft;
        this.saving = false;
        if (clearForm) this.form.reset();
      },
      error: error => this.handleSaveError(error)
    });
  }

  sendPrescription() {
    const draft = this.draft;
    if (this.saving || this.draftLoading || this.draftOutdated || !this.canPrescribe ||
        !draft?.medications.length || this.form.dirty) return;
    if (this.attempt?.version !== draft.version) this.attempt = { key: crypto.randomUUID(), version: draft.version };
    this.saving = true;
    this.saveError = '';
    this.notice = '';
    this.saveRequest = this.portal.records<Prescription>('POST', this.path + '/prescriptions', {
      draftVersion: draft.version
    }, this.attempt.key).subscribe({
      next: () => {
        this.attempt = undefined;
        this.saving = false;
        this.notice = 'Prescrição enviada. O PDF já está disponível para a paciente.';
        this.loadDraft();
        this.load();
      },
      error: error => this.handleSaveError(error)
    });
  }

  private handleSaveError(error: { status?: number }) {
    this.saveError = message(error);
    this.draftOutdated = error.status === 409;
    this.saving = false;
  }
}
