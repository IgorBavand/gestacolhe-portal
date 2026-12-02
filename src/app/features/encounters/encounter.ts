import { CommonModule } from '@angular/common';
import { Component, ElementRef, HostListener, Input, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { interval, Subscription } from 'rxjs';
import { Assessment, Details, Encounter, Patient, statuses } from '../../core/models';
import { Confirmation } from '../../core/confirmation';
import { message, Portal } from '../../core/session';
import { IconComponent } from '../../shared/icon';
import { PrenatalComponent } from '../patients/prenatal';
import { PrescriptionsComponent } from '../prescriptions/prescriptions';
import { SbarComponent } from '../sbar/sbar';
import { ResultComponent } from '../triage/result';
import { TriageComponent } from '../triage/triage';

@Component({
  selector: "app-encounter",
  standalone: true, imports: [CommonModule, RouterModule, IconComponent, TriageComponent, ResultComponent, SbarComponent, PrenatalComponent, PrescriptionsComponent],
  templateUrl: './encounter.html'
})
export class EncounterComponent implements OnInit, OnDestroy {
  @ViewChild(SbarComponent) sbar?: SbarComponent;
  @ViewChild(TriageComponent) triage?: TriageComponent;
  @ViewChild(PrescriptionsComponent) prescriptions?: PrescriptionsComponent;
  encounter?: Encounter;
  @Input() encounterId?: string;
  get path() { return '/encounters/' + encodeURIComponent(this.encounterId ?? this.route.snapshot.paramMap.get('encounterId')!); }
  get embedded() { return !!this.encounterId; }
  triageVisited = false;
  hasNews = false;
  private latestVersion?: number;
  private patientRequestStarted = false;
  private patientLoadError = '';
  patient?: Patient;
  assessments: Assessment[] = [];
  active?: Assessment;
  previousAssessments: Assessment[] = [];
  previousAssessment?: Assessment;
  historyOffset = 0;
  historyBusy = false;
  historyError = '';
  private historyLoaded = false;
  private historyRequest?: Subscription;
  labels = statuses;
  panel = 'overview';
  sbarVisited = false;
  prescriptionsVisited = false;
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
  constructor(public portal: Portal, private route: ActivatedRoute, private confirmation: Confirmation,
    private host: ElementRef<HTMLElement>) {}

  get mine() { return !!this.encounter?.assignedTo && this.encounter.assignedTo === this.portal.session?.professional.id; }
  get canAssess() { return this.mine && ['IN_TRIAGE', 'TRIAGED'].includes(this.encounter!.status); }
  get draftPath() { return this.path + '/triages/' + encodeURIComponent(this.active!.id) + '/sbar'; }
  ngOnInit() {
    this.load();
    this.tasks.add(interval(15000).subscribe(() => {
      if (!this.busy) this.load(this.offset, true);
      this.sbar?.checkForUpdates();
    }));
  }
  show(panel: string) {
    this.panel = panel;
    if (panel === 'sbar') this.sbarVisited = true;
    if (panel === 'triage') this.triageVisited = true;
    if (panel === 'prescriptions') this.prescriptionsVisited = true;
    if (panel === 'assessments' && !this.historyLoaded) this.loadAssessmentHistory();
  }
  @HostListener('window:beforeunload', ['$event'])
  protectReload(event: BeforeUnloadEvent) {
    if (this.portal.session && (this.busy || this.triage?.busy || this.triage?.attempt || this.triage?.form.dirty ||
        this.sbar?.busy || this.sbar?.hasEdits || this.prescriptions?.saving || this.prescriptions?.form.dirty)) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
  async canLeave() {
    if (this.prescriptions?.saving) {
      this.show('prescriptions');
      this.error = 'Aguarde a conclusão do registro da receita.';
      return false;
    }
    if (this.busy || this.triage?.busy || this.sbar?.busy || this.triage?.attempt) {
      this.show(this.triage?.busy || this.triage?.attempt ? 'triage' : this.sbar?.busy ? 'sbar' : this.panel);
      this.error = this.triage?.attempt
        ? 'Confirme o registro da triagem antes de sair do atendimento.'
        : 'Conclua a operação em andamento antes de sair do atendimento.';
      return false;
    }
    if (this.triage?.form.dirty || this.sbar?.hasEdits || this.prescriptions?.form.dirty) return this.confirmation.discard();
    return true;
  }
  async chooseAssessment(item: Assessment) {
    if (item.id === this.active?.id || this.sbar?.busy) return;
    if (this.sbar?.hasEdits && !await this.confirmation.discard()) return;
    this.active = item;
    this.savedAssessment = undefined;
  }
  reviewNews() { this.load(0); }
  trackAssessment(_index: number, assessment: Assessment) { return assessment.id; }

  loadAssessmentHistory(offset = this.historyOffset) {
    if (!this.encounter || this.historyBusy) return;
    this.historyBusy = true;
    this.historyError = '';
    this.historyRequest = this.portal.records<Assessment[]>('GET',
      this.path + '/assessment-history?limit=' + this.limit + '&offset=' + offset).subscribe({
      next: assessments => {
        this.previousAssessments = assessments;
        this.previousAssessment = undefined;
        this.historyOffset = offset;
        this.historyLoaded = true;
        this.historyBusy = false;
      },
      error: error => {
        this.historyError = message(error);
        this.historyBusy = false;
        if (error.status === 403 || error.status === 404) {
          this.previousAssessments = [];
          this.previousAssessment = undefined;
          this.historyLoaded = false;
          this.historyOffset = 0;
        }
      }
    });
  }

  ngOnDestroy() {
    this.refresh?.unsubscribe();
    this.historyRequest?.unsubscribe();
    this.tasks.unsubscribe();
  }
  load(offset = this.offset, automatic = false) {
    if (automatic && this.refresh && !this.refresh.closed) return;
    this.refresh?.unsubscribe();
    this.refresh = this.portal.records<Details>('GET', this.path + '?limit=' + this.limit + '&offset=' + offset).subscribe({
      next: data => {
        const initial = !this.loaded;
        this.loaded = true; this.loadError = ''; this.offset = offset;
        if (automatic && this.latestVersion !== undefined && this.latestVersion !== data.encounter.version) this.hasNews = true;
        if (!automatic && offset === 0) this.hasNews = false;
        this.latestVersion = data.encounter.version;
        if (this.encounter?.status === 'WAITING' && data.encounter.assignedTo && data.encounter.assignedTo !== this.portal.session?.professional.id) {
          this.notice = 'Outra pessoa assumiu este atendimento.';
        }
        this.encounter = data.encounter;
        if (initial && this.embedded && this.canAssess && data.encounter.status === 'IN_TRIAGE') this.show('triage');
        if (initial && this.panel === 'assessments') this.loadAssessmentHistory();
        this.assessments = data.triages;
        if (!this.active) this.active = data.triages[0];
        if (!this.patientRequestStarted) {
          this.patientRequestStarted = true;
          this.tasks.add(this.portal.records<Patient>('GET', '/patients/' + encodeURIComponent(data.encounter.patientId)).subscribe({
            next: patient => { if (!this.encounter) { this.patientRequestStarted = false; return; } this.patient = patient; if (this.error === this.patientLoadError) this.error = ''; },
            error: error => { this.patientRequestStarted = false; this.patientLoadError = message(error); this.error = this.patientLoadError; }
          }));
        }
      },
      error: error => {
        this.loadError = message(error);
        if (error.status === 403 || error.status === 404) {
          this.encounter = undefined;
          this.patient = undefined;
          this.active = undefined;
          this.savedAssessment = undefined;
          this.assessments = [];
          this.historyRequest?.unsubscribe();
          this.previousAssessments = [];
          this.previousAssessment = undefined;
          this.historyOffset = 0;
          this.historyBusy = false;
          this.historyLoaded = false;
          this.assessmentCycles.clear();
          this.cycle = '';
          this.loaded = false;
        }
      }
    });
  }
  async action(action: 'claim' | 'close') {
    if (!this.loaded || this.busy || this.triage?.busy || this.triage?.attempt || this.sbar?.busy || this.prescriptions?.saving) return;
    if (action === 'close' && (this.triage?.form.dirty || this.prescriptions?.form.dirty)) {
      if (!await this.confirmation.discard()) return;
      this.triage?.discardEdits();
      this.prescriptions?.form.reset();
    }
    this.refresh?.unsubscribe();
    this.busy = true; this.error = ''; this.notice = '';
    this.tasks.add(this.portal.records<Encounter>('POST', this.path + '/' + action).subscribe({
      next: updated => {
        this.encounter = updated; this.latestVersion = updated.version; this.busy = false;
        this.notice = action === 'claim' ? 'Atendimento assumido.' : 'Atendimento encerrado.';
        this.show(action === 'claim' ? 'triage' : 'overview');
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
    if (!this.sbar?.hasEdits && !this.sbar?.busy) this.active = assessment;
    this.offset = 0;
    if (this.encounter) this.encounter = { ...this.encounter, status: 'TRIAGED' };
    this.assessments = [assessment, ...this.assessments.filter(item => item.id !== assessment.id)];
    this.savedAssessment = assessment;
    this.notice = '';
    this.show('assessments');
    this.load();
    requestAnimationFrame(() => this.host.nativeElement.querySelector<HTMLElement>('[data-saved-result] h2')?.focus());
  }
  savedAssessment?: Assessment;
}
