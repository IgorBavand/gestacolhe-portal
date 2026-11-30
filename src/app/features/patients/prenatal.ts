import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnDestroy, Output } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subscription } from 'rxjs';
import { prenatalLabels, Result, uuidPattern } from '../../core/models';
import { message, Portal } from '../../core/session';

@Component({
  selector: 'app-prenatal', standalone: true, imports: [CommonModule, ReactiveFormsModule],
  template: `
    <section class="panel stack">
      <h2>Pré-natal</h2>
      <form class="stack" (ngSubmit)="load()">
        <label>UUID da gestação <input [formControl]="cycle" [attr.aria-invalid]="cycle.touched && cycle.invalid"><small>Informe o identificador da gestação para consultar o histórico.</small></label>
        <div class="inline"><button class="primary" [disabled]="busy">Consultar histórico</button><button type="button" [disabled]="busy" (click)="newCycle()">Criar identificador de gestação</button></div>
      </form>
      <p *ngIf="error" class="error" role="alert">{{error}}</p>
      <p *ngIf="notice" class="notice" role="status">{{notice}}</p>
      <p *ngIf="busy" role="status">Aguarde…</p>
      <ng-container *ngIf="activeCycle && activeCycle === cycle.value">
        <div *ngFor="let group of groups" class="prenatal-group">
          <h3>{{labels[group]}}</h3>
          <ul *ngIf="groupItems(group).length; else noItems"><li *ngFor="let item of groupItems(group)">{{item.name}}</li></ul>
          <ng-template #noItems><p>Nenhum item nesta situação.</p></ng-template>
        </div>
        <form class="stack" [formGroup]="form" (ngSubmit)="save()">
          <h3>Atualizar item do histórico</h3>
          <label>Código do item <input formControlName="item" maxlength="80" list="prenatal-items"><datalist id="prenatal-items"><option *ngFor="let item of items" [value]="item.id">{{item.name}}</option></datalist></label>
          <label>Situação <select formControlName="status"><option value="DESCONHECIDO">Histórico desconhecido</option><option value="REALIZADO">Realizado informado</option><option value="NAO_REALIZADO">Pendência confirmada</option></select></label>
          <div><button [disabled]="busy || form.invalid">Salvar situação</button></div>
        </form>
      </ng-container>
    </section>
  `
})
export class PrenatalComponent implements OnDestroy {
  @Input() patientId = '';
  @Input() result?: Result;
  @Input() selectedCycle = '';
  @Output() cycleSelected = new EventEmitter<string>();
  cycle = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(uuidPattern)] });
  form = new FormGroup({
    item: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern('[a-z0-9-]{1,80}')] }),
    status: new FormControl('DESCONHECIDO', { nonNullable: true })
  });
  activeCycle = '';
  history: Record<string, string> = {};
  labels = prenatalLabels;
  groups = ['AVALIAR_INDICACAO', 'HISTORICO_DESCONHECIDO', 'REALIZADO_INFORMADO', 'PENDENTE_CONFIRMADO'];
  busy = false;
  notice = '';
  error = '';
  private task?: Subscription;
  constructor(private portal: Portal) {}
  ngOnInit() { if (this.selectedCycle) { this.cycle.setValue(this.selectedCycle); this.load(); } }
  ngOnDestroy() { this.task?.unsubscribe(); }
  private path(cycle: string) { return '/patients/' + encodeURIComponent(this.patientId) + '/prenatal-cycles/' + cycle + '/items'; }
  get items() {
    const checklist = this.result?.checklistPreNatal || [];
    const entries = new Map(checklist.map(item => [item.item.id, { id: item.item.id, name: item.item.nome, group: item.situacao }]));
    for (const [id, saved] of Object.entries(this.history)) {
      const item = entries.get(id);
      const group = saved === 'REALIZADO' ? 'REALIZADO_INFORMADO' : item?.group === 'AVALIAR_INDICACAO' ? item.group :
        saved === 'NAO_REALIZADO' ? 'PENDENTE_CONFIRMADO' : 'HISTORICO_DESCONHECIDO';
      entries.set(id, { id, name: item?.name || id, group });
    }
    return [...entries.values()];
  }
  groupItems(group: string) { return this.items.filter(item => item.group === group); }
  newCycle() { this.cycle.setValue(crypto.randomUUID()); this.load(); }
  load() {
    if (this.busy) return;
    this.cycle.markAsTouched();
    if (this.cycle.invalid) { this.error = 'Informe um UUID válido.'; return; }
    const cycle = this.cycle.value;
    this.busy = true; this.error = '';
    this.task = this.portal.records<Record<string, string>>('GET', this.path(cycle)).subscribe({
      next: history => { this.activeCycle = cycle; this.history = history; this.cycleSelected.emit(cycle); this.busy = false; },
      error: error => { this.error = message(error); this.busy = false; }
    });
  }
  save() {
    if (this.busy || this.form.invalid || this.activeCycle !== this.cycle.value) return;
    const { item, status } = this.form.getRawValue();
    this.busy = true; this.error = ''; this.notice = '';
    this.task = this.portal.records<void>('PUT', this.path(this.activeCycle) + '/' + item, { status }).subscribe({
      next: () => { this.busy = false; this.notice = 'Histórico atualizado.'; this.load(); },
      error: error => { this.error = message(error); this.busy = false; }
    });
  }
}
