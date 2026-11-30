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
  names = new Map<string, string>();
  updated: Date | null = null;
  now = Date.now();
  offset = 0;
  readonly limit = 20;
  loading = false;
  failed = '';
  private lifetime = new Subscription();
  private refresh?: Subscription;

  constructor(public portal: Portal, private router: Router) {}
  ngOnInit() {
    this.load();
    this.lifetime.add(interval(30000).subscribe(() => this.load()));
  }
  ngOnDestroy() { this.refresh?.unsubscribe(); this.lifetime.unsubscribe(); }
  select(status: Status) {
    if (status === this.status) return;
    this.status = status;
    this.page(0);
  }
  page(offset: number) {
    this.offset = offset;
    this.rows = [];
    this.updated = null;
    this.load();
  }
  load() {
    this.refresh?.unsubscribe();
    this.loading = true;
    this.refresh = this.portal.records<Encounter[]>('GET', `/encounters?status=${this.status}&limit=${this.limit}&offset=${this.offset}`).subscribe({
      next: rows => { this.rows = rows; this.now = Date.now(); this.updated = new Date(); this.loading = false; this.failed = ''; },
      error: error => { this.loading = false; this.failed = message(error); }
    });
  }
  loadName(id: string) {
    if (this.names.has(id)) return;
    this.lifetime.add(this.portal.records<Patient>('GET', '/patients/' + encodeURIComponent(id)).subscribe({
      next: patient => this.names.set(id, patient.fullName), error: () => {}
    }));
  }
  wait(row: Encounter) {
    const end = row.closedAt ? Date.parse(row.closedAt) : this.now;
    const minutes = Math.max(0, Math.floor((end - Date.parse(row.openedAt)) / 60000));
    return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  }
  track(_index: number, row: Encounter) { return row.id; }
  start() { void this.router.navigateByUrl('/pacientes', { state: { opening: true } }); }
}
