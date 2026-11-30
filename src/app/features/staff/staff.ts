import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnDestroy, OnInit } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subscription } from 'rxjs';
import { Professional, Role } from '../../core/models';
import { message, Portal } from '../../core/session';
import { applyFieldErrors, focusInvalid } from '../../shared/validation';
import { IconComponent } from '../../shared/icon';

@Component({
  standalone: true, imports: [CommonModule, ReactiveFormsModule, IconComponent],
  templateUrl: './staff.html'
})
export class StaffComponent implements OnInit, OnDestroy {
  fields = [
    { key: 'displayName', label: 'Nome do profissional', max: 150 },
    { key: 'identitySubject', label: 'Identificador institucional (sub)', max: 255 },
    { key: 'council', label: 'Conselho profissional', max: 20 },
    { key: 'registration', label: 'Número do registro', max: 40 },
    { key: 'registrationRegion', label: 'UF do registro', max: 2 }
  ] as const;
  form = new FormGroup({
    displayName: new FormControl('', { nonNullable: true, validators: control => control.value.trim() ? null : { required: true } }),
    identitySubject: new FormControl('', { nonNullable: true, validators: control => control.value.trim() ? null : { required: true } }),
    council: new FormControl('', { nonNullable: true }), registration: new FormControl('', { nonNullable: true }),
    registrationRegion: new FormControl('', { nonNullable: true, validators: Validators.pattern('[a-zA-Z]{2}') })
  });
  role = new FormControl<Role>('CLINICIAN', { nonNullable: true });
  active = new FormControl(false, { nonNullable: true });
  verified = new FormControl(false, { nonNullable: true });
  rows: Professional[] = [];
  selected?: Professional;
  creating = false;
  busy = false;
  loading = false;
  error = '';
  notice = '';
  offset = 0;
  readonly limit = 20;
  private tasks = new Subscription();
  constructor(public portal: Portal, private host: ElementRef<HTMLElement>) {}
  ngOnInit() { this.load(); }
  ngOnDestroy() { this.tasks.unsubscribe(); }
  get needsVerification() { return this.role.value === 'CLINICIAN' && this.active.value; }
  load(offset = this.offset) {
    if (this.loading) return;
    this.loading = true;
    this.tasks.add(this.portal.records<Professional[]>('GET', '/professionals?limit=' + this.limit + '&offset=' + offset).subscribe({
      next: rows => { this.rows = rows; this.offset = offset; this.loading = false; },
      error: error => { this.loading = false; this.error = message(error); }
    }));
  }
  edit(professional: Professional) {
    this.selected = professional;
    this.role.setValue(professional.role);
    this.active.setValue(professional.active);
    this.verified.reset();
    this.error = '';
  }
  create() {
    this.form.markAllAsTouched();
    if (this.busy) return;
    if (this.form.invalid) { this.error = 'Confira os campos destacados.'; focusInvalid(this.host.nativeElement); return; }
    const { identitySubject, displayName, council, registration, registrationRegion } = this.form.getRawValue();
    if ([council, registration, registrationRegion].some(value => value.trim()) && [council, registration, registrationRegion].some(value => !value.trim())) {
      this.error = 'Preencha conselho, número e UF para informar o registro profissional.';
      return;
    }
    this.busy = true; this.error = ''; this.notice = '';
    this.tasks.add(this.portal.records<Professional>('POST', '/professionals', {
      identitySubject: identitySubject.trim(), displayName: displayName.trim(), council: council.trim() || null,
      registration: registration.trim() || null, registrationRegion: registrationRegion.trim().toUpperCase() || null
    }).subscribe({
      next: professional => {
        this.busy = false; this.creating = false; this.form.reset(); this.edit(professional);
        this.notice = 'Profissional cadastrado. Revise o vínculo para ativar o acesso.';
        this.load();
      },
      error: error => { this.busy = false; this.error = message(error); applyFieldErrors(error, this.form); focusInvalid(this.host.nativeElement); }
    }));
  }
  save() {
    if (!this.selected || this.busy || (this.needsVerification && !this.verified.value)) return;
    this.busy = true; this.error = ''; this.notice = '';
    this.tasks.add(this.portal.records<Professional>('PUT', '/professionals/' + encodeURIComponent(this.selected.id) + '/membership',
      { role: this.role.value, active: this.active.value }).subscribe({
      next: professional => {
        this.busy = false; this.edit(professional);
        this.rows = this.rows.map(row => row.id === professional.id ? professional : row);
        this.notice = professional.active ? 'Vínculo ativo.' : 'Vínculo inativo.';
      },
      error: error => { this.busy = false; this.error = message(error); }
    }));
  }
}
