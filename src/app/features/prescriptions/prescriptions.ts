import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges, OnDestroy, SimpleChanges } from '@angular/core';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { debounceTime, Subscription } from 'rxjs';
import { message, Portal } from '../../core/session';
import { IconComponent } from '../../shared/icon';
import { PrescriptionDownloadsComponent } from './prescription-downloads';
import type { PrescribedMedicine, Prescription } from './prescription-pdf';

interface PrescriptionDraft {
  version: number;
  medications: PrescribedMedicine[];
}

interface CatalogMedicine { id: number; name: string }
interface CatalogPage { items: CatalogMedicine[]; hasMore: boolean }

const fields = [
  { name: 'strength', label: 'Apresentação ou concentração', max: 80 },
  { name: 'route', label: 'Via de administração', max: 80 },
  { name: 'frequency', label: 'Frequência', max: 80 }
] as const;

const numericFields = [
  { name: 'doseValue', label: 'Dose', min: 0.001, step: 0.001 },
  { name: 'durationValue', label: 'Duração', min: 1, step: 1 },
  { name: 'quantityValue', label: 'Quantidade a dispensar', min: 1, step: 1 }
] as const;
type NumericField = typeof numericFields[number];
const numericMaximum = 999999.999;
const integerMaximum = Math.floor(numericMaximum);

@Component({
  selector: 'app-prescriptions',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, IconComponent, PrescriptionDownloadsComponent],
  styles: [`
    .counter { display: flex; gap: .4rem; align-items: center; }
    .counter input { flex: 1; min-width: 0; }
    .medicine-picker, .medicine-input { position: relative; }
    .medicine-input input { padding-inline-end: 2.5rem; }
    .medicine-input app-icon { position: absolute; inset-inline-end: .75rem; top: 50%; transform: translateY(-50%) rotate(90deg); pointer-events: none; }
    .medicine-menu { position: absolute; inset-inline: 0; top: 100%; z-index: 2; margin-top: .25rem; min-width: 0;
      background: var(--color-surface); border: 1px solid var(--line); border-radius: .6rem; box-shadow: 0 8px 24px #12222224; }
    .medicine-options { list-style: none; margin: 0; padding: .25rem; max-height: 15rem; overflow-y: auto; }
    .medicine-options li { padding: .6rem .75rem; border-radius: .35rem; cursor: pointer; }
    .medicine-options li:hover, .medicine-options .highlighted { background: var(--tint); }
    .medicine-feedback { padding: .55rem .75rem; }
  `],
  template: `
    <section class="panel stack" *ngIf="canPrescribe">
      <h2>Receitar medicamento</h2>
      <p>Adicione os medicamentos ao rascunho da consulta. A paciente recebe um único PDF ao enviar a prescrição.</p>
      <p *ngIf="draftLoading" role="status">Carregando rascunho…</p>
      <form class="stack" [formGroup]="form" (ngSubmit)="addMedication()" *ngIf="draft">
        <fieldset class="stack" [disabled]="saving || draftLoading">
          <legend>Medicamento</legend>
          <div class="medicine-picker" (focusout)="catalogFocusOut($event)">
            <label for="medicine-search">Medicamento</label>
            <div class="medicine-input">
              <input #medicineSearch id="medicine-search" type="text" [formControl]="catalogSearch"
                maxlength="120" placeholder="Selecione ou busque um medicamento" autocomplete="off"
                role="combobox" aria-autocomplete="list" aria-required="true" aria-controls="medicine-options"
                [attr.aria-expanded]="catalogOpen"
                [attr.aria-activedescendant]="catalogOpen && highlightedMedicine ? 'medicine-option-' + highlightedMedicine.id : null"
                (focus)="openCatalog(); medicineSearch.select()" (click)="openCatalog()"
                (input)="catalogInput()" (keydown)="catalogKeydown($event)"/>
              <app-icon name="chevron"/>
            </div>
            <div *ngIf="catalogOpen" class="medicine-menu">
              <ul id="medicine-options" class="medicine-options" role="listbox" aria-label="Medicamentos"
                [attr.aria-busy]="catalogLoading" (scroll)="catalogScroll($event)">
                <li *ngFor="let option of catalog; index as index; trackBy: trackCatalogMedicine"
                  [id]="'medicine-option-' + option.id" role="option"
                  [attr.aria-selected]="form.controls.medicine.value?.id === option.id"
                  [class.highlighted]="index === catalogHighlight"
                  (mousedown)="$event.preventDefault()" (click)="selectMedicine(option)">{{option.name}}</li>
              </ul>
              <p *ngIf="catalogLoading" class="medicine-feedback" role="status">Buscando medicamentos…</p>
              <div *ngIf="catalogError" class="medicine-feedback" role="alert">{{catalogError}}
                <button type="button" (click)="loadCatalog(catalogFailedOffset)">Tentar novamente</button>
              </div>
              <p *ngIf="!catalogLoading && !catalogError && !catalog.length" class="medicine-feedback">
                Nenhum medicamento encontrado.
              </p>
            </div>
          </div>
          <div class="form-grid">
            <label *ngFor="let field of fields">{{field.label}}
              <input [formControlName]="field.name" [attr.maxlength]="field.max" required>
            </label>
          </div>
          <div class="form-grid">
            <div class="stack" *ngFor="let field of numericFields">
              <label [for]="field.name">{{field.label}}</label>
              <div class="counter">
                <button type="button" [attr.aria-label]="'Diminuir ' + field.label" (click)="stepNumber(field, -1)">−</button>
                <input [id]="field.name" type="number" [formControlName]="field.name" [min]="field.min"
                  [max]="field.step === 1 ? integerMaximum : numericMaximum" [step]="field.step" required/>
                <button type="button" [attr.aria-label]="'Aumentar ' + field.label" (click)="stepNumber(field, 1)">+</button>
              </div>
              <small *ngIf="form.controls[field.name].dirty && form.controls[field.name].invalid">
                {{field.step === 1 ? 'Informe um número inteiro positivo.' : 'Informe um número positivo com até três casas decimais.'}}
              </small>
            </div>
          </div>
          <div class="form-grid">
            <label>Unidade da dose <input formControlName="doseUnit" maxlength="40" required/></label>
            <label>Unidade da duração
              <select formControlName="durationUnit" required>
                <option value="">Selecione a unidade</option>
                <option value="HOURS">Horas</option><option value="DAYS">Dias</option>
                <option value="WEEKS">Semanas</option><option value="MONTHS">Meses</option>
              </select>
            </label>
            <label>Unidade da quantidade <input formControlName="quantityUnit" maxlength="40" required/></label>
          </div>
          <label>Orientações adicionais <small>Opcional</small>
            <textarea formControlName="instructions" rows="3" maxlength="400"></textarea>
          </label>
        </fieldset>
        <div class="inline">
          <button type="submit" [disabled]="saving || draftLoading || draftOutdated || form.invalid || draft.medications.length >= 20">Adicionar medicamento</button>
          <button *ngIf="form.dirty" type="button" [disabled]="saving" (click)="clearMedicationForm()">Limpar campos</button>
        </div>
      </form>
      <ng-container *ngIf="draft as current">
        <h3>Medicamentos da prescrição</h3>
        <p *ngIf="!current.medications.length">Nenhum medicamento adicionado.</p>
        <ol *ngIf="current.medications.length">
          <li class="record-row" *ngFor="let medication of current.medications; index as index">
            <div><strong>{{medication.medicine}}</strong>
              <small>{{medication.strength}} · {{medication.dose}} · {{medication.route}}</small>
              <small>{{medication.frequency}} · {{medication.duration}} · Quantidade {{medication.quantity}}</small>
              <small *ngIf="medication.instructions">{{medication.instructions}}</small>
            </div>
            <button type="button" [disabled]="saving || draftLoading || draftOutdated" (click)="removeMedication(index)"
              [attr.aria-label]="'Remover ' + medication.medicine" title="Remover medicamento">
              <app-icon name="trash"/>
            </button>
          </li>
        </ol>
        <p *ngIf="current.medications.length">O PDF fica disponível como cópia sem assinatura digital.</p>
        <div>
          <button type="button" class="primary" [disabled]="saving || draftLoading || draftOutdated || !current.medications.length || form.dirty"
            (click)="sendPrescription()">Enviar prescrição</button>
        </div>
        <small *ngIf="form.dirty && current.medications.length">Adicione o medicamento em edição ou limpe os campos antes de enviar.</small>
      </ng-container>
      <p *ngIf="notice" class="notice" role="status">{{notice}}</p>
      <div *ngIf="saveError" class="error" role="alert">{{saveError}}
        <button *ngIf="!draft || draftOutdated" type="button" [disabled]="draftLoading" (click)="loadDraft()">Atualizar rascunho</button>
      </div>
    </section>
    <section class="panel stack">
      <h2>Receitas deste atendimento</h2>
      <p *ngIf="loading" role="status">Carregando receitas…</p>
      <p *ngIf="loadError" class="error" role="alert">{{loadError}}
        <button type="button" (click)="load()">Tentar novamente</button>
      </p>
      <p *ngIf="!loading && !loadError && !prescriptions.length">Nenhuma receita registrada.</p>
      <app-prescription-downloads [prescriptions]="prescriptions" [path]="downloadPath"/>
    </section>
  `
})
export class PrescriptionsComponent implements OnChanges, OnDestroy {
  @Input() path = '';
  @Input() canPrescribe = false;
  get downloadPath() { return this.portal.unitPath + this.path + '/prescriptions'; }
  readonly fields = fields;
  readonly numericFields = numericFields;
  readonly numericMaximum = numericMaximum;
  readonly integerMaximum = integerMaximum;
  readonly catalogPageSize = 10;
  readonly catalogSearch = new FormControl('', { nonNullable: true });
  readonly form = this.fb.group({
    medicine: this.fb.control<CatalogMedicine | null>(null, Validators.required),
    strength: this.fb.nonNullable.control('', Validators.required),
    route: this.fb.nonNullable.control('', Validators.required),
    frequency: this.fb.nonNullable.control('', Validators.required),
    doseValue: this.fb.control<number | null>(null, [
      Validators.required, Validators.min(0.001), Validators.max(numericMaximum), Validators.pattern(/^\d+(\.\d{1,3})?$/)
    ]),
    durationValue: this.integerControl(),
    quantityValue: this.integerControl(),
    doseUnit: this.fb.nonNullable.control('', Validators.required),
    durationUnit: this.fb.nonNullable.control<NonNullable<PrescribedMedicine['durationUnit']> | ''>('', Validators.required),
    quantityUnit: this.fb.nonNullable.control('', Validators.required),
    instructions: this.fb.nonNullable.control('')
  });
  catalog: CatalogMedicine[] = [];
  catalogOpen = false;
  catalogHighlight = -1;
  catalogFailedOffset = 0;
  catalogOffset = 0;
  catalogHasMore = false;
  catalogLoading = false;
  catalogError = '';
  private catalogRequest?: Subscription;
  private readonly searchSubscription = this.catalogSearch.valueChanges.pipe(debounceTime(250))
    .subscribe(() => { if (this.canPrescribe && this.catalogOpen) this.loadCatalog(); });
  prescriptions: Prescription[] = [];
  draft?: PrescriptionDraft;
  draftLoading = false;
  draftOutdated = false;
  loading = false;
  saving = false;
  loadError = '';
  saveError = '';
  notice = '';
  private listRequest?: Subscription;
  private draftRequest?: Subscription;
  private saveRequest?: Subscription;
  private attempt?: { key: string; version: number };

  constructor(private fb: FormBuilder, private portal: Portal) {}
  ngOnChanges(changes: SimpleChanges) {
    if (changes['path']) this.load();
    if (this.canPrescribe && (changes['path'] || changes['canPrescribe'])) this.loadDraft();
  }
  ngOnDestroy() {
    this.listRequest?.unsubscribe();
    this.draftRequest?.unsubscribe();
    this.saveRequest?.unsubscribe();
    this.catalogRequest?.unsubscribe();
    this.searchSubscription.unsubscribe();
  }

  private integerControl() {
    return this.fb.control<number | null>(null, [
      Validators.required, Validators.min(1), Validators.max(integerMaximum), Validators.pattern(/^\d+$/)
    ]);
  }

  get highlightedMedicine(): CatalogMedicine | undefined { return this.catalog[this.catalogHighlight]; }

  trackCatalogMedicine(_index: number, option: CatalogMedicine) { return option.id; }

  openCatalog() {
    if (this.catalogOpen) return;
    this.catalogOpen = true;
    this.loadCatalog();
  }

  catalogInput() {
    const medicine = this.form.controls.medicine;
    medicine.setValue(null);
    medicine.markAsDirty();
    this.catalogOpen = true;
    this.catalogRequest?.unsubscribe();
    this.catalogLoading = true;
    this.resetCatalogResults();
  }

  selectMedicine(option: CatalogMedicine) {
    const medicine = this.form.controls.medicine;
    medicine.setValue(option);
    medicine.markAsDirty();
    this.catalogSearch.setValue(option.name, { emitEvent: false });
    this.catalogOpen = false;
  }

  clearMedicationForm() {
    this.form.reset();
    this.catalogSearch.setValue('', { emitEvent: false });
    this.catalogOpen = false;
  }

  catalogFocusOut(event: FocusEvent) {
    const next = event.relatedTarget;
    if (!(next instanceof Node) || !(event.currentTarget as HTMLElement).contains(next)) this.catalogOpen = false;
  }

  catalogKeydown(event: KeyboardEvent) {
    const key = event.key;
    if (key === 'Escape' && this.catalogOpen) {
      event.preventDefault();
      this.catalogOpen = false;
    } else if (key === 'Enter' && this.catalogOpen) {
      event.preventDefault();
      if (this.highlightedMedicine) this.selectMedicine(this.highlightedMedicine);
    } else if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      this.openCatalog();
      const next = this.catalogHighlight + (key === 'ArrowDown' ? 1 : -1);
      if (next >= this.catalog.length) this.loadMoreCatalog();
      else if (next >= 0) {
        this.catalogHighlight = next;
        (event.currentTarget as HTMLElement).closest('.medicine-picker')
          ?.querySelectorAll('.medicine-options li')[next]?.scrollIntoView({ block: 'nearest' });
      }
    }
  }

  catalogScroll(event: Event) {
    const list = event.currentTarget as HTMLElement;
    if (list.scrollHeight - list.scrollTop - list.clientHeight <= 8) this.loadMoreCatalog();
  }

  private loadMoreCatalog() {
    if (!this.catalogLoading && !this.catalogError && this.catalogHasMore) {
      this.loadCatalog(this.catalogOffset + this.catalogPageSize);
    }
  }

  private resetCatalogResults() {
    this.catalog = [];
    this.catalogOffset = 0;
    this.catalogHasMore = false;
    this.catalogHighlight = -1;
    this.catalogError = '';
  }

  loadCatalog(offset = 0) {
    this.catalogRequest?.unsubscribe();
    if (!offset) this.resetCatalogResults();
    this.catalogLoading = true;
    this.catalogError = '';
    const query = '?search=' + encodeURIComponent(this.catalogSearch.value.trim()) +
      '&limit=' + this.catalogPageSize + '&offset=' + offset;
    this.catalogRequest = this.portal.records<CatalogPage>('GET', this.path + '/prescriptions/medications' + query).subscribe({
      next: page => {
        this.catalog = [...this.catalog, ...page.items];
        this.catalogOffset = offset;
        this.catalogHasMore = page.hasMore;
        this.catalogLoading = false;
      },
      error: error => {
        this.catalogFailedOffset = offset;
        this.catalogError = message(error);
        this.catalogLoading = false;
      }
    });
  }

  stepNumber(field: NumericField, direction: -1 | 1) {
    const control = this.form.controls[field.name];
    const next = Math.round(((control.value ?? 0) + direction) * 1000) / 1000;
    control.setValue(Math.min(field.step === 1 ? integerMaximum : numericMaximum, Math.max(field.min, next)));
    control.markAsDirty();
  }

  load() {
    this.listRequest?.unsubscribe();
    this.loading = true;
    this.loadError = '';
    this.listRequest = this.portal.records<Prescription[]>('GET', this.path + '/prescriptions').subscribe({
      next: items => { this.prescriptions = items; this.loading = false; },
      error: error => { this.loadError = message(error); this.loading = false; }
    });
  }

  loadDraft() {
    this.draftRequest?.unsubscribe();
    this.draftLoading = true;
    this.saveError = '';
    this.draftRequest = this.portal.records<PrescriptionDraft>('GET', this.path + '/prescriptions/draft').subscribe({
      next: draft => { this.draft = draft; this.draftLoading = false; this.draftOutdated = false; },
      error: error => { this.saveError = message(error); this.draftLoading = false; }
    });
  }

  addMedication() {
    if (this.saving || this.draftLoading || this.form.invalid || !this.canPrescribe ||
        !this.draft || this.draft.medications.length >= 20) return;
    const { medicine, durationUnit, ...data } = this.form.getRawValue();
    if (!medicine || !durationUnit) return;
    const medication: PrescribedMedicine = {
      ...data, medicine: medicine.name, catalogId: medicine.id, durationUnit,
      dose: '', duration: '', quantity: ''
    };
    for (const field of fields) medication[field.name] = medication[field.name].trim();
    medication.instructions = medication.instructions.trim();
    medication.doseUnit = medication.doseUnit?.trim();
    medication.quantityUnit = medication.quantityUnit?.trim();
    if (fields.some(field => !medication[field.name]) || !medication.doseUnit || !medication.quantityUnit) {
      this.saveError = 'Preencha todos os campos obrigatórios.';
      return;
    }
    this.saveDraft([...this.draft.medications, medication], true);
  }

  removeMedication(index: number) {
    if (this.saving || this.draftLoading || !this.canPrescribe || !this.draft) return;
    this.saveDraft(this.draft.medications.filter((_item, position) => position !== index));
  }

  private saveDraft(medications: PrescribedMedicine[], clearForm = false) {
    if (!this.draft || this.draftOutdated) return;
    this.saving = true;
    this.saveError = '';
    this.notice = '';
    this.saveRequest = this.portal.records<PrescriptionDraft>('PUT', this.path + '/prescriptions/draft', {
      version: this.draft.version, medications
    }).subscribe({
      next: draft => {
        this.draft = draft;
        this.saving = false;
        if (clearForm) this.clearMedicationForm();
      },
      error: error => this.handleSaveError(error)
    });
  }

  sendPrescription() {
    const draft = this.draft;
    if (this.saving || this.draftLoading || this.draftOutdated || !this.canPrescribe ||
        !draft?.medications.length || this.form.dirty) return;
    if (this.attempt?.version !== draft.version) this.attempt = { key: crypto.randomUUID(), version: draft.version };
    this.saving = true;
    this.saveError = '';
    this.notice = '';
    this.saveRequest = this.portal.records<Prescription>('POST', this.path + '/prescriptions', {
      draftVersion: draft.version
    }, this.attempt.key).subscribe({
      next: () => {
        this.attempt = undefined;
        this.saving = false;
        this.notice = 'Prescrição enviada. O PDF já está disponível para a paciente.';
        this.loadDraft();
        this.load();
      },
      error: error => this.handleSaveError(error)
    });
  }

  private handleSaveError(error: { status?: number }) {
    this.saveError = message(error);
    this.draftOutdated = error.status === 409;
    this.saving = false;
  }
}
