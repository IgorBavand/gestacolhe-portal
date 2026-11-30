import { CommonModule } from '@angular/common';
import { Component, ElementRef, EventEmitter, Input, OnDestroy, Output } from '@angular/core';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subscription } from 'rxjs';
import { Assessment, isoDate, Result, risks, uuidPattern } from '../../core/models';
import { Confirmation } from '../../core/confirmation';
import { measureLabels, signs } from './clinical-labels';
import { message, Portal } from '../../core/session';
import { applyFieldErrors, focusInvalid } from '../../shared/validation';
import { ResultComponent } from './result';

const text = () => new FormControl('', { nonNullable: true });
function numeric(min: number, max: number, decimal = false) {
  return (control: AbstractControl) => {
    const value = control.value.trim();
    const number = Number(value.replace(',', '.'));
    return !value || ((decimal ? /^\d+([,.]\d+)?$/ : /^\d+$/).test(value) && number >= min && number <= max) ? null : { range: true };
  };
}
const date = (control: AbstractControl) => !control.value || isoDate(control.value) ? null : { date: true };
const measurement = (value: string) => value.trim() ? Number(value.trim().replace(',', '.')) : null;
const fieldNames: Record<string, string> = {
  chiefComplaint: 'complaint', queixaPrincipal: 'complaint', notes: 'notes', observacoes: 'notes',
  systolicBloodPressure: 'systolic', paSistolica: 'systolic', diastolicBloodPressure: 'diastolic', paDiastolica: 'diastolic',
  frequenciaCardiaca: 'heartRate', temperatura: 'temperature', lastMenstrualPeriod: 'lmp', dumIso: 'lmp',
  ultrasoundDate: 'ultrasound', dataUltrassomIso: 'ultrasound', ultrasoundAgeWeeks: 'weeks', igUltrassomSemanas: 'weeks',
  ultrasoundAgeDays: 'days', igUltrassomDias: 'days', prenatalCycleId: 'cycle', decisionReason: 'reason'
};
const measures = [
  { key: 'systolic', label: measureLabels.systolic, validator: numeric(20, 300) },
  { key: 'diastolic', label: measureLabels.diastolic, validator: numeric(10, 250) },
  { key: 'heartRate', label: measureLabels.heartRate, validator: numeric(0, 300) },
  { key: 'temperature', label: measureLabels.temperature, validator: numeric(20, 46, true) }
] as const;

@Component({
  selector: 'app-triage', standalone: true, imports: [CommonModule, ReactiveFormsModule, ResultComponent],
  templateUrl: './triage.html'
})
export class TriageComponent implements OnDestroy {
  @Input() path = '';
  @Input() cycle = '';
  @Input() canRegister = false;
  @Output() saved = new EventEmitter<{ assessment: Assessment; cycle: string | null }>();
  signs = signs;
  measures = measures;
  risks = Object.entries(risks);
  form = new FormGroup({
    complaint: new FormControl('', { nonNullable: true, validators: [Validators.required, control => control.value.trim() ? null : { required: true }] }),
    notes: text(), type: text(), firstVisit: text(),
    systolic: new FormControl('', { nonNullable: true, validators: measures[0].validator }),
    diastolic: new FormControl('', { nonNullable: true, validators: measures[1].validator }),
    heartRate: new FormControl('', { nonNullable: true, validators: measures[2].validator }),
    temperature: new FormControl('', { nonNullable: true, validators: measures[3].validator }),
    lmp: new FormControl('', { nonNullable: true, validators: date }),
    ultrasound: new FormControl('', { nonNullable: true, validators: date }),
    weeks: new FormControl('', { nonNullable: true, validators: numeric(0, 45) }),
    days: new FormControl('', { nonNullable: true, validators: numeric(0, 6) }),
    clinicalSigns: new FormGroup(Object.fromEntries(signs.map(([key]) => [key, new FormControl('DESCONHECIDO', { nonNullable: true })]))),
    decision: text(), reason: text(),
    cycle: new FormControl('', { nonNullable: true, validators: Validators.pattern(uuidPattern) })
  });
  busy = false;
  error = '';
  preview?: Result;
  private previewValues?: string;
  private uncertainEarlier = false;
  private decisionChecked = false;

  get previewStale() { return !!this.preview && this.previewValues !== this.previewValuesFor(this.payload()); }
  get divergentDecision() {
    const decision = this.form.controls.decision.value;
    return !!(this.preview && !this.previewStale && decision && this.preview.classificacaoRisco.cor !== decision);
  }
  get missingDecisionReason() {
    return this.decisionChecked && this.divergentDecision && !this.form.controls.reason.value.trim();
  }
  private request?: Subscription;
  attempt?: { key: string; body: ReturnType<TriageComponent['payload']> };
  constructor(private portal: Portal, private host: ElementRef<HTMLElement>, private confirmation: Confirmation) {}
  ngOnChanges() {
    if (!this.form.controls.cycle.dirty && !this.attempt && !this.busy) this.form.controls.cycle.setValue(this.cycle);
  }
  discardEdits() { this.form.reset({ cycle: this.cycle }); this.preview = undefined; this.error = ''; this.decisionChecked = false; }
  async startReassessment() {
    if (!this.attempt || this.busy || !this.canRegister) return;
    if (await this.confirmation.ask('Iniciar reavaliação?',
      'O envio anterior pode ter sido registrado. Uma reavaliação cria um novo registro. Confira o envio anterior sempre que possível.',
      'Iniciar reavaliação', 'Voltar para confirmar registro')) {
      this.attempt = undefined; this.uncertainEarlier = true; this.error = '';
    }
  }
  get reassessment() { return this.uncertainEarlier; }
  ngOnDestroy() { this.request?.unsubscribe(); }
  invalid(key: string) { const control = this.form.get(key); return !!control?.invalid && control.touched; }

  private payload() {
    const value = this.form.getRawValue();
    return {
      clinicalData: { queixaPrincipal: value.complaint.trim(), observacoes: value.notes.trim() || null,
        tipoDemanda: value.type || null, primeiraConsultaPreNatal: value.firstVisit ? value.firstVisit === 'yes' : null,
        paSistolica: measurement(value.systolic), paDiastolica: measurement(value.diastolic),
        frequenciaCardiaca: measurement(value.heartRate), temperatura: measurement(value.temperature),
        dumIso: isoDate(value.lmp), dataUltrassomIso: isoDate(value.ultrasound),
        igUltrassomSemanas: measurement(value.weeks), igUltrassomDias: measurement(value.days), sinaisClinicos: value.clinicalSigns },
      decision: value.decision || null, decisionReason: value.reason.trim() || null, prenatalCycleId: value.cycle || null
    };
  }

  private previewValuesFor(body: ReturnType<TriageComponent['payload']>) {
    return JSON.stringify([body.clinicalData, body.prenatalCycleId]);
  }

  submit(preview = false) {
    if (this.busy) return;
    if (this.attempt && !preview) { this.send(this.attempt, true); return; }
    if (!this.canRegister) return;
    this.form.markAllAsTouched();
    const body = this.payload();
    const ultrasound = [body.clinicalData.dataUltrassomIso, body.clinicalData.igUltrassomSemanas, body.clinicalData.igUltrassomDias];
    if (ultrasound.some(value => value !== null) && ultrasound.some(value => value === null)) {
      this.error = 'Preencha a data, as semanas e os dias do ultrassom.';
      this.host.nativeElement.querySelector<HTMLElement>('[formControlName="ultrasound"]')?.focus();
      return;
    }
    if (this.form.invalid) {
      this.error = 'Confira os campos destacados.';
      focusInvalid(this.host.nativeElement);
      return;
    }
    if (!preview) this.decisionChecked = true;
    if (!preview && this.missingDecisionReason) {
      this.error = 'Justifique a diferença entre a decisão profissional e a classificação sugerida.';
      this.host.nativeElement.querySelector<HTMLElement>('#triage-decision-reason')?.focus();
      return;
    }
    if (preview) {
      this.busy = true; this.error = '';
      this.request = this.portal.request<Result>('POST', '/obstetricia/triagem', body.clinicalData).subscribe({
        next: value => { this.preview = value; this.previewValues = this.previewValuesFor(body); this.busy = false; },
        error: error => { this.error = message(error); this.busy = false; this.showFieldErrors(error); }
      });
      return;
    }
    this.send({ key: crypto.randomUUID(), body });
  }

  private showFieldErrors(error: unknown) {
    applyFieldErrors(error, this.form, fieldNames);
    focusInvalid(this.host.nativeElement);
  }

  private send(attempt: NonNullable<TriageComponent['attempt']>, confirming = false) {
    this.busy = true;
    this.error = '';
    this.request = this.portal.records<Assessment>('POST', this.path + '/triages', attempt.body, attempt.key).subscribe({
      next: value => {
        this.busy = false; this.attempt = undefined; this.preview = undefined; this.uncertainEarlier = false; this.decisionChecked = false;
        this.form.reset({ cycle: attempt.body.prenatalCycleId || '' });
        this.saved.emit({ assessment: value, cycle: attempt.body.prenatalCycleId });
      },
      error: error => {
        this.busy = false;
        const uncertain = error.status === 0 || error.status >= 500 || (confirming && error.status !== 400);
        this.error = uncertain ? 'Não foi possível confirmar o registro. ' + message(error) : message(error);
        this.attempt = uncertain ? attempt : undefined;
        this.showFieldErrors(error);
      }
    });
  }
}
