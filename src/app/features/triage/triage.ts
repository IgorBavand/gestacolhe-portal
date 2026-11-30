import { CommonModule } from '@angular/common';
import { Component, ElementRef, EventEmitter, Input, OnDestroy, Output } from '@angular/core';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subscription } from 'rxjs';
import { Assessment, isoDate, Result, risks, uuidPattern } from '../../core/models';
import { message, Portal } from '../../core/session';
import { applyFieldErrors, focusInvalid } from '../../shared/validation';
import { ResultComponent } from './result';

const signs = [
  ['CONVULSAO_OU_ECLAMPSIA', 'Convulsão ou eclâmpsia'], ['INSTABILIDADE_HEMODINAMICA', 'Instabilidade hemodinâmica'],
  ['HEMORRAGIA_GRAVE', 'Hemorragia grave'], ['PROLAPSO_CORDAO', 'Prolapso de cordão'],
  ['BRADICARDIA_FETAL_GRAVE', 'Bradicardia fetal grave'], ['IMINENCIA_ECLAMPSIA', 'Iminência de eclâmpsia'],
  ['CEFALEIA_INTENSA', 'Cefaleia intensa'], ['ALTERACOES_VISUAIS', 'Alterações visuais ou escotomas'],
  ['DOR_EPIGASTRICA', 'Dor epigástrica'], ['SANGRAMENTO_MODERADO_OU_INTENSO', 'Sangramento moderado ou intenso'],
  ['REDUCAO_MOVIMENTOS_FETAIS_RELEVANTE', 'Redução relevante de movimentos fetais'],
  ['SUSPEITA_PERDA_LIQUIDO', 'Suspeita de perda de líquido amniótico'], ['TRABALHO_PARTO_ATIVO', 'Trabalho de parto ativo'],
  ['FEBRE_RELEVANTE', 'Febre relevante no contexto clínico']
];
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
  { key: 'systolic', label: 'PA sistólica (mmHg)', validator: numeric(20, 300) },
  { key: 'diastolic', label: 'PA diastólica (mmHg)', validator: numeric(10, 250) },
  { key: 'heartRate', label: 'Frequência cardíaca (bpm)', validator: numeric(0, 300) },
  { key: 'temperature', label: 'Temperatura (°C)', validator: numeric(20, 46, true) }
] as const;

@Component({
  selector: 'app-triage', standalone: true, imports: [CommonModule, ReactiveFormsModule, ResultComponent],
  templateUrl: './triage.html'
})
export class TriageComponent implements OnDestroy {
  @Input() path = '';
  @Input() cycle = '';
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
  private request?: Subscription;
  attempt?: { key: string; body: ReturnType<TriageComponent['payload']> };
  constructor(private portal: Portal, private host: ElementRef<HTMLElement>) {}
  ngOnChanges() { this.form.controls.cycle.setValue(this.cycle); }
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

  submit(preview = false) {
    if (this.busy) return;
    if (this.attempt && !preview) { this.send(this.attempt); return; }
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
    if (preview) {
      this.busy = true; this.error = '';
      this.request = this.portal.request<Result>('POST', '/obstetricia/triagem', body.clinicalData).subscribe({
        next: value => { this.preview = value; this.busy = false; },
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

  private send(attempt: NonNullable<TriageComponent['attempt']>) {
    this.busy = true;
    this.error = '';
    this.request = this.portal.records<Assessment>('POST', this.path + '/triages', attempt.body, attempt.key).subscribe({
      next: value => {
        this.busy = false; this.attempt = undefined; this.preview = undefined;
        this.form.reset({ cycle: attempt.body.prenatalCycleId || '' });
        this.saved.emit({ assessment: value, cycle: attempt.body.prenatalCycleId });
      },
      error: error => {
        this.busy = false;
        const uncertain = error.status === 0 || error.status >= 500;
        this.error = uncertain ? 'Não foi possível confirmar o registro. ' + message(error) : message(error);
        this.attempt = uncertain ? attempt : undefined;
        this.showFieldErrors(error);
      }
    });
  }
}
