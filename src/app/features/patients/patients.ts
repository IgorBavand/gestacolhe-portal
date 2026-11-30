import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnDestroy, OnInit } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { catchError, concat, map, merge, of, Subject, Subscription, switchMap, timer } from 'rxjs';
import { Encounter, isoDate, Patient } from '../../core/models';
import { Confirmation } from '../../core/confirmation';
import { Portal, message } from '../../core/session';
import { applyFieldErrors, focusInvalid } from '../../shared/validation';
import { IconComponent } from '../../shared/icon';

@Component({
  standalone: true, imports: [CommonModule, ReactiveFormsModule, RouterModule, IconComponent],
  templateUrl: './patients.html'
})
export class PatientsComponent implements OnInit, OnDestroy {
  search = new FormControl('', { nonNullable: true });
  form = new FormGroup({ fullName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(150)] }),
    birthDate: new FormControl('', { nonNullable: true, validators: control => isoDate(control.value) ? null : { date: true } }) });
  rows: Patient[] = [];
  loading = false;
  error = '';
  actionError = '';
  offset = 0;
  readonly limit = 20;
  creating = false;
  editing: Patient | null = null;
  confirming = false;
  bindingIdentity = false;
  identitySubject = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(255)] });
  busy = false;
  opening = !!history.state?.opening;
  selected: Patient | null = null;
  private refresh = new Subject<void>();
  private tasks = new Subscription();

  constructor(public portal: Portal, private router: Router, private host: ElementRef<HTMLElement>, private confirmation: Confirmation) {}
  ngOnInit() {
    this.tasks.add(merge(of(false), this.refresh.pipe(map(() => false)), this.search.valueChanges.pipe(map(() => {
      this.offset = 0;
      return true;
    }))).pipe(switchMap(delayed => concat(of({ loading: true, rows: [], error: '' }),
      timer(delayed ? 300 : 0).pipe(switchMap(() => this.portal.records<Patient[]>('GET',
        '/patients?' + new URLSearchParams({ search: this.search.value.trim(), limit: String(this.limit), offset: String(this.offset) }))),
      map(rows => ({ loading: false, rows, error: '' })),
      catchError(error => of({ loading: false, rows: [], error: message(error) })))
    ))).subscribe(state => Object.assign(this, state)));
  }
  ngOnDestroy() { this.tasks.unsubscribe(); }
  page(offset: number) { this.offset = offset; this.refresh.next(); }
  canLeave() { return !this.busy && ((!this.form.dirty && !this.identitySubject.dirty) || this.confirmation.discard()); }
  choose(patient: Patient) {
    if (this.busy || this.bindingIdentity) return;
    this.selected = patient; this.actionError = ''; this.confirming = false;
    this.focus('selected-patient');
  }
  private focus(id: string) {
    requestAnimationFrame(() => this.host.nativeElement.querySelector<HTMLElement>('#' + id)?.focus());
  }
  switchPatient() {
    this.selected = null; this.confirming = false; this.focus('patient-search');
  }
  edit() {
    if (!this.selected) return;
    this.editing = this.selected;
    this.form.reset({ fullName: this.selected.fullName, birthDate: this.selected.birthDate.split('-').reverse().join('/') });
    this.creating = true;
    this.actionError = '';
    this.focus('patient-form-title');
  }
  startCreate() {
    this.creating = true;
    this.editing = null;
    this.form.reset();
    this.actionError = '';
    this.focus('patient-form-title');
  }
  showIdentity() {
    if (!this.selected || !this.portal.admin || this.portal.demoActive) return;
    this.bindingIdentity = true;
    this.actionError = '';
    this.focus('telecare-subject');
  }
  async cancelIdentity() {
    if (this.identitySubject.dirty && !await this.confirmation.discard()) return;
    this.resetIdentity();
    this.focus('selected-patient');
  }
  private resetIdentity() {
    this.identitySubject.reset();
    this.bindingIdentity = false;
    this.actionError = '';
  }
  bindIdentity() {
    const subject = this.identitySubject.value.trim();
    if (!this.selected || !this.portal.admin || this.busy || !this.bindingIdentity) return;
    if (!subject || this.identitySubject.invalid) {
      this.identitySubject.markAsTouched();
      this.focus('telecare-subject');
      return;
    }
    this.busy = true;
    this.actionError = '';
    this.tasks.add(this.portal.records<void>('PUT', '/patients/' + encodeURIComponent(this.selected.id) + '/telecare-identity', { subject }).subscribe({
      next: () => {
        this.busy = false;
        this.resetIdentity();
        this.portal.notice = 'Conta da paciente vinculada ao teleatendimento.';
        this.focus('selected-patient');
      },
      error: error => {
        this.busy = false;
        this.actionError = error.status === 409 ? 'Este vínculo entra em conflito com uma conta já vinculada. Confira a titularidade.' : message(error);
      }
    }));
  }
  async cancelForm() {
    if (this.form.dirty && !await this.confirmation.discard()) return;
    this.creating = false; this.editing = null; this.actionError = '';
    this.form.reset();
    this.focus(this.selected ? 'selected-patient' : 'patient-search');
  }
  confirmOpen() { this.confirming = true; this.actionError = ''; this.focus('selected-patient'); }
  save() {
    this.form.markAllAsTouched();
    const { fullName, birthDate } = this.form.getRawValue();
    if (this.form.invalid || !fullName.trim() || this.busy) {
      if (!fullName.trim()) this.form.controls.fullName.setErrors({ required: true });
      focusInvalid(this.host.nativeElement);
      return;
    }
    this.busy = true;
    this.actionError = '';
    const editing = this.editing;
    this.tasks.add(this.portal.records<Patient>(editing ? 'PUT' : 'POST', '/patients' + (editing ? '/' + encodeURIComponent(editing.id) : ''),
      { fullName: fullName.trim(), birthDate: isoDate(birthDate) }).subscribe({
      next: patient => {
        this.busy = false; this.creating = false; this.editing = null; this.form.reset(); this.choose(patient);
        this.portal.notice = editing ? 'Cadastro atualizado.' : 'Paciente cadastrada.'; this.refresh.next();
      },
      error: error => {
        this.busy = false; this.actionError = message(error);
        applyFieldErrors(error, this.form); focusInvalid(this.host.nativeElement);
      }
    }));
  }
  open() {
    if (!this.selected || !this.confirming || this.busy) return;
    this.busy = true;
    this.actionError = '';
    this.tasks.add(this.portal.records<Encounter>('POST', '/encounters', { patientId: this.selected.id }).subscribe({
      next: () => { this.busy = false; this.portal.queueFilter = { status: 'WAITING', offset: 0 }; this.portal.notice = 'Atendimento aberto e adicionado à fila.'; void this.router.navigateByUrl('/fila'); },
      error: error => { this.busy = false; this.actionError = message(error); }
    }));
  }
}
