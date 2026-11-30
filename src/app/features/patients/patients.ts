import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnDestroy, OnInit } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { catchError, concat, map, merge, of, Subject, Subscription, switchMap, timer } from 'rxjs';
import { Encounter, isoDate, Patient } from '../../core/models';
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
  busy = false;
  opening = !!history.state?.opening;
  selected: Patient | null = null;
  private refresh = new Subject<void>();
  private tasks = new Subscription();

  constructor(public portal: Portal, private router: Router, private host: ElementRef<HTMLElement>) {}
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
  choose(patient: Patient) { this.selected = patient; this.actionError = ''; }
  create() {
    this.form.markAllAsTouched();
    const { fullName, birthDate } = this.form.getRawValue();
    if (this.form.invalid || !fullName.trim() || this.busy) {
      if (!fullName.trim()) this.form.controls.fullName.setErrors({ required: true });
      focusInvalid(this.host.nativeElement);
      return;
    }
    this.busy = true;
    this.actionError = '';
    this.tasks.add(this.portal.records<Patient>('POST', '/patients', { fullName: fullName.trim(), birthDate: isoDate(birthDate) }).subscribe({
      next: patient => {
        this.busy = false; this.creating = false; this.choose(patient); this.form.reset();
        this.portal.notice = 'Paciente cadastrada.'; this.refresh.next();
      },
      error: error => {
        this.busy = false; this.actionError = message(error);
        applyFieldErrors(error, this.form); focusInvalid(this.host.nativeElement);
      }
    }));
  }
  open() {
    if (!this.selected || this.busy) return;
    this.busy = true;
    this.actionError = '';
    this.tasks.add(this.portal.records<Encounter>('POST', '/encounters', { patientId: this.selected.id }).subscribe({
      next: () => { this.portal.notice = 'Atendimento aberto e adicionado à fila.'; void this.router.navigateByUrl('/fila'); },
      error: error => { this.busy = false; this.actionError = message(error); }
    }));
  }
}
