import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { RouterModule } from '@angular/router';
import { interval, Subscription } from 'rxjs';
import { Assessment, Details, Encounter, Patient, statuses } from '../../core/models';
import { message, Portal } from '../../core/session';
import { IconComponent } from '../../shared/icon';
import { PrenatalComponent } from '../patients/prenatal';
import { SbarComponent } from '../sbar/sbar';
import { ResultComponent } from '../triage/result';
import { TriageComponent } from '../triage/triage';

@Component({
  standalone: true, imports: [CommonModule, RouterModule, IconComponent, TriageComponent, ResultComponent, SbarComponent, PrenatalComponent],
  templateUrl: './encounter.html'
})
export class EncounterComponent implements OnInit, OnDestroy {
  encounter = this.portal.selectedEncounter!;
  path = '/encounters/' + encodeURIComponent(this.encounter.id);
  patient?: Patient;
  assessments: Assessment[] = [];
  active?: Assessment;
  labels = statuses;
  panel = 'overview';
  sbarVisited = false;
  private assessmentCycles = new Map<string, string>();
  error = '';
  loadError = '';
  notice = '';
  busy = false;
  loaded = false;
  cycle = '';
  offset = 0;
  readonly limit = 20;
  private tasks = new Subscription();
  private refresh?: Subscription;
  constructor(public portal: Portal) {}

  get mine() { return this.encounter.assignedTo === this.portal.session?.professional.id; }
  get canAssess() { return this.mine && ['IN_TRIAGE', 'TRIAGED'].includes(this.encounter.status); }
  get draftPath() { return this.path + '/triages/' + encodeURIComponent(this.active!.id) + '/sbar'; }
  ngOnInit() {
    this.load();
    this.tasks.add(this.portal.records<Patient>('GET', '/patients/' + encodeURIComponent(this.encounter.patientId)).subscribe({
      next: patient => this.patient = patient, error: error => this.error = message(error)
    }));
    this.tasks.add(interval(15000).subscribe(() => { if (!this.busy) this.load(); }));
  }
  ngOnDestroy() { this.refresh?.unsubscribe(); this.tasks.unsubscribe(); }
  load(offset = this.offset) {
    this.refresh?.unsubscribe();
    this.refresh = this.portal.records<Details>('GET', this.path + '?limit=' + this.limit + '&offset=' + offset).subscribe({
      next: data => {
        this.loaded = true; this.loadError = ''; this.offset = offset;
        if (this.encounter.status === 'WAITING' && data.encounter.assignedTo && data.encounter.assignedTo !== this.portal.session?.professional.id) {
          this.notice = 'Outra pessoa assumiu este atendimento.';
        }
        this.encounter = data.encounter;
        this.assessments = data.triages;
        if (!this.active || !data.triages.some(item => item.id === this.active?.id)) this.active = data.triages[0];
      },
      error: error => this.loadError = message(error)
    });
  }
  action(action: 'claim' | 'close') {
    if (!this.loaded || this.busy) return;
    this.refresh?.unsubscribe();
    this.busy = true; this.error = ''; this.notice = '';
    this.tasks.add(this.portal.records<Encounter>('POST', this.path + '/' + action).subscribe({
      next: updated => {
        this.encounter = updated; this.busy = false;
        this.notice = action === 'claim' ? 'Atendimento assumido.' : 'Atendimento encerrado.';
        this.panel = action === 'claim' ? 'triage' : 'overview';
        this.load();
      },
      error: error => { this.busy = false; this.error = message(error); if (error.status === 409) this.load(); }
    }));
  }
  get prenatalResult() {
    return this.active && this.cycle && this.assessmentCycles.get(this.active.id) === this.cycle
      ? this.active.result : undefined;
  }
  linkCycle(cycle: string) { this.cycle = cycle; }
  saved(assessment: Assessment, cycle: string | null) {
    if (cycle) {
      this.cycle = cycle;
      this.assessmentCycles.set(assessment.id, cycle);
    }
    this.active = assessment;
    this.offset = 0;
    this.encounter = { ...this.encounter, status: 'TRIAGED' };
    this.assessments = [assessment, ...this.assessments.filter(item => item.id !== assessment.id)];
    this.notice = 'Triagem registrada.';
    this.panel = 'assessments';
    this.load();
  }
}
