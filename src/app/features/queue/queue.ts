import { CommonModule, registerLocaleData } from '@angular/common';
import localePt from '@angular/common/locales/pt';
import { Component, Directive, ElementRef, EventEmitter, OnDestroy, OnInit, Output } from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { Subscription, interval } from 'rxjs';
import { Encounter, Patient, Status, statuses } from '../../core/models';
import { message, Portal } from '../../core/session';
import { IconComponent } from '../../shared/icon';
registerLocaleData(localePt);

@Directive({ selector: '[appVisible]', standalone: true })
export class VisibleDirective implements OnInit, OnDestroy {
  @Output() appVisible = new EventEmitter<void>();
  private observer?: IntersectionObserver;
  constructor(private element: ElementRef<HTMLElement>) {}
  ngOnInit() {
    this.observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        this.appVisible.emit();
        this.observer?.disconnect();
      }
    });
    this.observer.observe(this.element.nativeElement);
  }
  ngOnDestroy() { this.observer?.disconnect(); }
}

@Component({
  standalone: true, imports: [CommonModule, RouterModule, IconComponent, VisibleDirective],
  templateUrl: './queue.html'
})
export class QueueComponent implements OnInit, OnDestroy {
  states = Object.keys(statuses) as Status[];
  labels = statuses;
  status: Status = 'WAITING';
  rows: Encounter[] = [];
  names = new Map<string, { loading: boolean; name?: string; failed?: boolean }>();
  updated: Date | null = null;
  now = Date.now();
  offset = 0;
  readonly limit = 20;
  loading = false;
  failed = '';
  private lifetime = new Subscription();
  private refresh?: Subscription;
  private videoRefresh?: Subscription;
  private videoQueueRefresh?: Subscription;
  videoWaiting: number | null = null;
  videoQueueLoading = false;
  videoQueueError = '';
  hasActiveVideo = false;
  videoEncounterId?: string;
  openingVideoId?: string;

  constructor(public portal: Portal, private router: Router) {}
  ngOnInit() {
    this.status = this.portal.queueFilter.status;
    this.offset = this.portal.queueFilter.offset;
    this.load();
    this.lifetime.add(interval(30000).subscribe(() => this.load()));
  }
  ngOnDestroy() {
    this.refresh?.unsubscribe();
    this.videoRefresh?.unsubscribe();
    this.videoQueueRefresh?.unsubscribe();
    this.lifetime.unsubscribe();
  }
  select(status: Status) {
    if (status === this.status) return;
    this.status = status;
    this.page(0);
  }
  page(offset: number) {
    this.offset = offset;
    this.portal.queueFilter = { status: this.status, offset };
    this.rows = [];
    this.updated = null;
    this.load();
  }
  load() {
    this.loadVideoEncounter();
    this.loadVideoQueue();
    this.refresh?.unsubscribe();
    this.loading = true;
    this.refresh = this.portal.records<Encounter[]>('GET', `/encounters?status=${this.status}&limit=${this.limit}&offset=${this.offset}`).subscribe({
      next: rows => { this.rows = rows; this.now = Date.now(); this.updated = new Date(); this.loading = false; this.failed = ''; },
      error: error => {
        this.loading = false; this.failed = message(error);
        if (error.status === 403) { this.rows = []; this.names.clear(); this.updated = null; }
      }
    });
  }
  isVideoEncounter(row: Encounter) { return this.videoEncounterId === row.id; }
  open(row: Encounter) {
    if (!this.isVideoEncounter(row)) { this.portal.openDetails(row); return; }
    if (this.openingVideoId) return;
    this.openingVideoId = row.id;
    this.lifetime.add(this.portal.records<{ encounterId?: string } | null>('GET', '/telecare/physician/active').subscribe({
      next: active => {
        this.openingVideoId = undefined;
        this.videoEncounterId = active?.encounterId;
        this.hasActiveVideo = !!active;
        if (this.isVideoEncounter(row)) {
          void this.router.navigateByUrl('/teleatendimento/medico', { state: { encounterId: row.id } });
        } else this.portal.openDetails(row);
      },
      error: () => {
        this.openingVideoId = undefined;
        if (this.portal.unit) this.portal.openDetails(row);
      }
    }));
  }
  private loadVideoEncounter() {
    if (!this.portal.unit?.canProvideTelecare || this.portal.demoActive) return;
    this.videoRefresh?.unsubscribe();
    this.videoRefresh = this.portal.records<{ encounterId?: string } | null>('GET', '/telecare/physician/active').subscribe({
      next: active => {
        this.videoEncounterId = active?.encounterId;
        this.hasActiveVideo = !!active;
      },
      error: () => {
        this.videoEncounterId = undefined;
        this.hasActiveVideo = false;
      }
    });
  }
  loadVideoQueue() {
    if (!this.portal.unit?.canProvideTelecare || this.portal.demoActive || this.videoQueueLoading) return;
    this.videoQueueLoading = true;
    this.videoQueueRefresh = this.portal.records<{ waiting: number }>('GET', '/telecare/physician/queue').subscribe({
      next: queue => {
        this.videoWaiting = queue.waiting;
        this.videoQueueLoading = false;
        this.videoQueueError = '';
      },
      error: error => {
        this.videoWaiting = null;
        this.videoQueueLoading = false;
        this.videoQueueError = message(error);
      }
    });
  }
  loadName(id: string, retry = false) {
    const existing = this.names.get(id);
    if (existing && (!retry || !existing.failed)) return;
    this.names.set(id, { loading: true });
    this.lifetime.add(this.portal.records<Patient>('GET', '/patients/' + encodeURIComponent(id)).subscribe({
      next: patient => { if (this.names.has(id)) this.names.set(id, { loading: false, name: patient.fullName }); },
      error: () => { if (this.names.has(id)) this.names.set(id, { loading: false, failed: true }); }
    }));
  }
  openingFormat(opened: string) {
    return new Date(opened).toDateString() === new Date(this.now).toDateString() ? 'HH:mm' : 'dd/MM/yyyy, HH:mm';
  }
  wait(row: Encounter) {
    const end = row.closedAt ? Date.parse(row.closedAt) : this.now;
    const minutes = Math.max(0, Math.floor((end - Date.parse(row.openedAt)) / 60000));
    return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  }
  track(_index: number, row: Encounter) { return row.id; }
  start() { void this.router.navigateByUrl('/pacientes', { state: { opening: true } }); }
}
