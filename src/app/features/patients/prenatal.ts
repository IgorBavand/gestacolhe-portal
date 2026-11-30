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
        <label>Identificador da gestação <input [formControl]="cycle" aria-describedby="cycle-help" [attr.aria-invalid]="cycle.touched && cycle.invalid">
          <small id="cycle-help">Use o UUID já informado pela equipe para consultar o histórico desta gestação.</small>
        </label>
        <div><button class="primary" [disabled]="busy">Consultar histórico</button></div>
      </form>
      <p *ngIf="error" class="error" role="alert">{{error}}</p>
      <p *ngIf="notice" class="notice" role="status">{{notice}}</p>
      <p *ngIf="busy" role="status">Aguarde…</p>
      <ng-container *ngIf="activeCycle && activeCycle === cycle.value">
        <details>
          <summary>Gestação consultada</summary>
          <p class="preserve-text">{{activeCycle}}</p>
          <button (click)="copyCycle()">Copiar identificador</button>
        </details>
        <p *ngIf="!result">A avaliação selecionada não tem vínculo conhecido com esta gestação. Veja o histórico informado abaixo.</p>
        <p *ngIf="!items.length">Nenhum item de histórico encontrado para este identificador.</p>
        <article *ngFor="let item of items" class="prenatal-group stack">
          <div><h3>{{item.name || 'Item do histórico'}}</h3><small>Código {{item.id}}</small></div>
          <div class="form-grid">
            <div><strong>Indicação nesta avaliação</strong><p>{{item.indication ? labels[item.indication] : result ? 'Fora do checklist desta avaliação' : 'Vínculo com avaliação desconhecido'}}</p></div>
            <div><strong>Histórico informado</strong><p>{{item.saved ? labels[item.saved] : 'Sem registro de realização'}}</p></div>
          </div>
        </article>
        <form class="stack" [formGroup]="form" (ngSubmit)="save()">
          <h3>Atualizar histórico informado</h3>
          <label *ngIf="items.length && !manualItem; else manual">Item
            <select formControlName="item"><option value="">Selecione pelo nome</option>
              <option *ngFor="let item of items" [value]="item.id">{{item.name || 'Item do histórico'}} ({{item.id}})</option>
            </select>
          </label>
          <ng-template #manual><label>Código do item <input formControlName="item" maxlength="80"></label></ng-template>
          <div *ngIf="items.length"><button type="button" (click)="manualItem = !manualItem; form.controls.item.reset()">{{manualItem ? 'Selecionar item da lista' : 'Informar outro código'}}</button></div>
          <label>Situação <select formControlName="status"><option value="DESCONHECIDO">Histórico desconhecido</option><option value="REALIZADO">Realizado informado</option><option value="NAO_REALIZADO">Não realizado informado</option></select></label>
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
  manualItem = false;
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
    const indications = new Map(checklist.map(item => [item.item.id, item]));
    const ids = new Set([...indications.keys(), ...Object.keys(this.history)]);
    return [...ids].map(id => ({
      id, name: indications.get(id)?.item.nome,
      indication: indications.get(id)?.situacao,
      saved: this.history[id]
    }));
  }
  async copyCycle() {
    try { await navigator.clipboard.writeText(this.activeCycle); this.notice = 'Identificador copiado.'; }
    catch { this.error = 'Selecione e copie o identificador exibido.'; }
  }
  load() {
    if (this.busy) return;
    this.cycle.markAsTouched();
    if (this.cycle.invalid) { this.error = 'Informe um UUID válido.'; return; }
    const cycle = this.cycle.value;
    this.busy = true; this.error = '';
    this.task = this.portal.records<Record<string, string>>('GET', this.path(cycle)).subscribe({
      next: history => { if (this.activeCycle !== cycle) { this.form.reset(); this.manualItem = false; }
        this.activeCycle = cycle; this.history = history; this.cycleSelected.emit(cycle); this.busy = false; },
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
