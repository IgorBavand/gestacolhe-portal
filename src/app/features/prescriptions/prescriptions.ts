import { CommonModule } from '@angular/common';
import { Component, Input, OnDestroy, OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subscription } from 'rxjs';
import { message, Portal } from '../../core/session';
import { PrescriptionDownloadsComponent } from './prescription-downloads';
import { downloadPrescription, PrescribedMedicine, Prescription } from './prescription-pdf';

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
  imports: [CommonModule, ReactiveFormsModule, PrescriptionDownloadsComponent],
  template: `
    <section class="panel stack" *ngIf="canPrescribe">
      <h2>Receitar medicamento</h2>
      <p>Preencha os campos para registrar a receita no atendimento. O PDF será disponibilizado no histórico da paciente como cópia sem assinatura digital.</p>
      <form class="stack" [formGroup]="form" (ngSubmit)="prescribe()">
        <fieldset class="stack" [disabled]="saving">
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
        <div><button type="submit" class="primary" [disabled]="saving || form.invalid">{{saving ? 'Registrando…' : 'Prescrever e gerar PDF'}}</button></div>
      </form>
      <p *ngIf="notice" class="notice" role="status">{{notice}}</p>
      <p *ngIf="saveError" class="error" role="alert">{{saveError}}</p>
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
export class PrescriptionsComponent implements OnInit, OnDestroy {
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
  loading = false;
  saving = false;
  loadError = '';
  saveError = '';
  notice = '';
  private listRequest?: Subscription;
  private saveRequest?: Subscription;
  private attempt?: { key: string; payload: string };

  constructor(private fb: FormBuilder, private portal: Portal) {}
  ngOnInit() { this.load(); }
  ngOnDestroy() {
    this.listRequest?.unsubscribe();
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

  prescribe() {
    if (this.saving || this.form.invalid || !this.canPrescribe) return;
    const medication: PrescribedMedicine = this.form.getRawValue();
    for (const field of fields) medication[field.name] = medication[field.name].trim();
    medication.instructions = medication.instructions.trim();
    if (fields.some(field => !medication[field.name])) {
      this.saveError = 'Preencha todos os campos obrigatórios.';
      return;
    }
    const payload = JSON.stringify(medication);
    if (this.attempt?.payload !== payload) this.attempt = { key: crypto.randomUUID(), payload };
    this.saving = true;
    this.saveError = '';
    this.notice = '';
    this.saveRequest = this.portal.records<Prescription>('POST', this.path + '/prescriptions', medication, this.attempt.key).subscribe({
      next: async item => {
        this.attempt = undefined;
        this.form.reset();
        this.notice = 'Receita registrada e vinculada ao atendimento.';
        this.load();
        try {
          await downloadPrescription(this.portal, this.downloadPath, item.id);
        } catch {
          this.saveError = 'Receita registrada. Use Baixar PDF para tentar novamente.';
        } finally {
          this.saving = false;
        }
      },
      error: error => { this.saveError = message(error); this.saving = false; }
    });
  }
}
