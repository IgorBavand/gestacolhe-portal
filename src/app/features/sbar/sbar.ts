import { CommonModule } from '@angular/common';
import { Component, ElementRef, Input, OnChanges, OnDestroy } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subscription } from 'rxjs';
import { Draft, SbarContent } from '../../core/models';
import { message, Portal } from '../../core/session';
import { applyFieldErrors, focusInvalid } from '../../shared/validation';
import { IconComponent } from '../../shared/icon';

const fields = [
  { key: 'situation', wire: 'situacao', label: 'Situação', max: 1000 },
  { key: 'background', wire: 'breveHistorico', label: 'Breve Histórico', max: 1000 },
  { key: 'assessment', wire: 'avaliacao', label: 'Avaliação', max: 2000 },
  { key: 'recommendation', wire: 'recomendacao', label: 'Recomendação', max: 2000 }
] as const;

@Component({
  selector: 'app-sbar', standalone: true, imports: [CommonModule, ReactiveFormsModule, IconComponent],
  templateUrl: './sbar.html'
})
export class SbarComponent implements OnChanges, OnDestroy {
  @Input() path = '';
  fields = fields;
  form = new FormGroup({
    situation: this.control(1000), background: this.control(1000),
    assessment: this.control(2000), recommendation: this.control(2000)
  });
  confirmation = new FormControl(false, { nonNullable: true });
  draft?: Draft;
  local?: SbarContent;
  selectedFields = new Set<keyof SbarContent>();
  serverChanged = false;
  private checking?: Subscription;
  get hasEdits() { return this.form.dirty || !!this.local; }
  busy = false;
  error = '';
  notice = '';
  private task?: Subscription;
  constructor(private portal: Portal, private host: ElementRef<HTMLElement>) {}
  private control(max: number) {
    return new FormControl('', { nonNullable: true, validators: [Validators.maxLength(max), control => control.value.trim() ? null : { required: true }] });
  }
  ngOnChanges() {
    this.checking?.unsubscribe();
    this.local = undefined;
    this.selectedFields.clear();
    this.serverChanged = false;
    this.notice = '';
    this.error = '';
    this.draft = undefined;
    this.form.reset();
    this.load();
  }
  ngOnDestroy() { this.task?.unsubscribe(); this.checking?.unsubscribe(); }
  checkForUpdates() {
    if (!this.draft || this.busy || this.serverChanged || (this.checking && !this.checking.closed)) return;
    const version = this.draft.version;
    this.checking = this.portal.records<Draft>('GET', this.path).subscribe({
      next: latest => { if (this.draft?.version === version && latest.version !== version) this.serverChanged = true; },
      error: () => {}
    });
  }
  load() {
    this.task?.unsubscribe();
    this.busy = true;
    this.error = '';
    this.task = this.portal.records<Draft>('GET', this.path).subscribe({
      next: draft => {
        if (this.form.dirty && draft.version === this.draft?.version && !this.local) {
          this.busy = false;
          this.serverChanged = false;
          return;
        }
        if (this.form.dirty && !this.local) this.keepLocal(this.form.getRawValue());
        this.apply(draft);
      },
      error: error => { this.error = message(error); this.busy = false; }
    });
  }
  private apply(draft: Draft) {
    this.draft = draft;
    this.serverChanged = false;
    const { situacao, breveHistorico, avaliacao, recomendacao } = draft.content;
    this.form.reset({ situation: situacao, background: breveHistorico, assessment: avaliacao, recommendation: recomendacao });
    this.confirmation.reset();
    this.busy = false;
  }
  private keepLocal(content: SbarContent) {
    this.local = content;
    this.selectedFields.clear();
  }
  toggleField(key: keyof SbarContent, selected: boolean) {
    if (selected) this.selectedFields.add(key);
    else this.selectedFields.delete(key);
  }
  restore() {
    if (this.busy || this.serverChanged || !this.local || !this.selectedFields.size) return;
    for (const key of this.selectedFields) this.form.controls[key].setValue(this.local[key]);
    this.form.markAsDirty();
    this.discardLocal();
    this.error = '';
  }
  discardLocal() {
    this.local = undefined;
    this.selectedFields.clear();
  }
  submit(action: 'save' | 'generate' | 'approve') {
    if (this.busy || this.serverChanged || !this.draft || this.draft.approvedAt) return;
    if (action === 'save') {
      this.form.markAllAsTouched();
      if (this.form.invalid) { this.error = 'Preencha os quatro campos para salvar o rascunho.'; focusInvalid(this.host.nativeElement); return; }
    } else if (this.form.dirty || this.local || (action === 'approve' && !this.confirmation.value)) return;
    const version = this.draft.version;
    const content = this.form.getRawValue();
    this.busy = true; this.error = ''; this.notice = '';
    this.task = this.portal.records<Draft>(action === 'save' ? 'PUT' : 'POST',
      this.path + (action === 'save' ? '' : '/' + action), action === 'save' ? { version, content } : { version }).subscribe({
      next: draft => {
        this.apply(draft);
        this.local = undefined;
        this.notice = action === 'save' ? 'Rascunho salvo.' : action === 'generate' ? 'Rascunho assistido disponível.' : 'SBAR aprovado.';
      },
      error: error => {
        this.busy = false;
        if (error.status === 409) {
          this.serverChanged = true;
          if (action === 'save') this.keepLocal(content);
          this.notice = 'Outra sessão alterou o SBAR. Confira a versão atual.';
          this.load();
        } else {
          this.error = action === 'generate' && error.status === 503 ? 'IA indisponível. Resultado clínico disponível.' : message(error);
          applyFieldErrors(error, this.form); focusInvalid(this.host.nativeElement);
        }
      }
    });
  }
}
