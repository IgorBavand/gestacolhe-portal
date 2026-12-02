import { HttpErrorResponse } from '@angular/common/http';
import { map, timer } from 'rxjs';
import { Assessment, Draft, Encounter, Patient, Professional, Result, Role } from './models';

const names = ['Mariana Costa', 'Camila Nascimento', 'Juliana Almeida', 'Larissa Oliveira', 'Beatriz Martins', 'Renata Lima', 'Isabela Pereira', 'Sofia Ribeiro'];
const unitIds = ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'];
const blankDraft = { situacao: 'Atendimento obstétrico simulado.', breveHistorico: 'Histórico a revisar.', avaliacao: 'Avaliação sintética para demonstração.', recomendacao: 'Revisar o registro antes da aprovação.' };

export class DemoApi {
  private patients: Record<string, Patient[]> = {};
  private encounters: Record<string, Encounter[]> = {};
  private assessments = new Map<string, Assessment[]>();
  private drafts = new Map<string, Draft>();
  private history = new Map<string, Record<string, string>>();
  private attempts = new Map<string, Assessment>();
  private staff: Record<string, Professional[]> = {};
  private actor = { id: crypto.randomUUID(), displayName: 'Ana Ribeiro' };
  private units = unitIds.map((id, index) => ({ id, name: index ? 'Unidade Jardim das Flores' : 'Maternidade Santa Aurora', role: this.role }));

  constructor(private role: Role) {
    for (const unit of this.units) {
      const patients = unit.id === unitIds[0] ? names.map((fullName, index) => ({
        id: crypto.randomUUID(), fullName, birthDate: `199${index}-04-12`
      })) : [];
      this.patients[unit.id] = patients;
      this.encounters[unit.id] = patients.map((patient, index) => ({
        id: crypto.randomUUID(), patientId: patient.id,
        status: index < 5 ? 'WAITING' : index === 5 ? 'IN_TRIAGE' : index === 6 ? 'TRIAGED' : 'CLOSED',
        assignedTo: index < 5 ? null : this.actor.id, openedAt: new Date(Date.now() - (47 - index * 8 + (index > 5 ? 25 : 0)) * 60000).toISOString(),
        closedAt: index === 7 ? new Date().toISOString() : null, version: 0
      }));
      this.staff[unit.id] = [];
    }
  }

  request<T>(method: string, path: string, body?: any, key?: string) {
    return timer(160).pipe(map(() => this.handle(method, path, body, key) as T));
  }

  private fail(status: number): never { throw new HttpErrorResponse({ status }); }

  private handle(method: string, path: string, body: any, key?: string): unknown {
    if (path === '/me') return { professional: this.actor, units: this.units };
    if (path === '/units') return this.units;
    if (path === '/obstetricia/triagem') return this.fixture();
    const [pathname, search = ''] = path.split('?');
    const [, , unit, resource, id, action, record, subresource, operation] = pathname.split('/');
    const query = new URLSearchParams(search);
    const offset = Number(query.get('offset') || 0);
    const limit = Number(query.get('limit') || 20);
    if (!this.units.some(item => item.id === unit)) this.fail(403);
    if (resource === 'professionals' && this.role === 'ADMIN') {
      if (method === 'GET') return this.staff[unit].slice(offset, offset + limit);
      if (method === 'POST') {
        const professional = { ...body, id: crypto.randomUUID(), active: false, role: 'CLINICIAN' };
        this.staff[unit] = [...this.staff[unit], professional];
        return professional;
      }
      const professional = this.staff[unit].find(item => item.id === id);
      if (!professional) this.fail(404);
      if (body.active && body.role === 'CLINICIAN' && !(professional.council && professional.registration && professional.registrationRegion)) this.fail(400);
      Object.assign(professional, body);
      return { ...professional };
    }
    if (resource === 'patients') {
      const patients = this.patients[unit];
      if (!id) {
        if (method === 'GET') {
          const term = (query.get('search') || '').toLocaleLowerCase('pt-BR');
          return patients.filter(patient => patient.fullName.toLocaleLowerCase('pt-BR').includes(term)).slice(offset, offset + limit);
        }
        const patient = { ...body, id: crypto.randomUUID() };
        patients.push(patient);
        return patient;
      }
      const patient = patients.find(item => item.id === id);
      if (!patient) this.fail(404);
      if (action === 'prenatal-cycles') {
        if (this.role !== 'CLINICIAN') this.fail(403);
        const historyKey = [unit, id, record].join('/');
        const items = this.history.get(historyKey) || {};
        if (method === 'PUT') this.history.set(historyKey, { ...items, [operation]: body.status });
        return method === 'GET' ? { ...items } : undefined;
      }
      if (method === 'PUT') Object.assign(patient, { fullName: body.fullName, birthDate: body.birthDate });
      return { ...patient };
    }
    if (resource !== 'encounters') this.fail(404);
    const encounters = this.encounters[unit];
    if (!id) {
      if (method === 'GET') return encounters.filter(item => item.status === query.get('status')).slice(offset, offset + limit).map(item => ({ ...item }));
      if (!this.patients[unit].some(item => item.id === body.patientId)) this.fail(404);
      const encounter: Encounter = { id: crypto.randomUUID(), patientId: body.patientId, status: 'WAITING', assignedTo: null, openedAt: new Date().toISOString(), closedAt: null, version: 0 };
      encounters.push(encounter);
      return { ...encounter };
    }
    if (this.role !== 'CLINICIAN') this.fail(403);
    const encounter = encounters.find(item => item.id === id);
    if (!encounter) this.fail(404);
    const triages = this.assessments.get(id) || [];
    if (!action) return { encounter: { ...encounter }, triages: triages.slice(offset, offset + limit) };
    if (method === 'GET' && action === 'assessment-history') {
      return encounters.filter(item => item.id !== id && item.patientId === encounter.patientId)
        .flatMap(item => this.assessments.get(item.id) || [])
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id))
        .slice(offset, offset + limit);
    }
    if (action === 'claim') {
      if (encounter.status !== 'WAITING' && !(encounter.status === 'IN_TRIAGE' && encounter.assignedTo === this.actor.id)) this.fail(409);
      Object.assign(encounter, { status: 'IN_TRIAGE', assignedTo: this.actor.id, version: encounter.version + 1 });
      return { ...encounter };
    }
    if (action === 'close') {
      if (encounter.assignedTo !== this.actor.id) this.fail(403);
      if (encounter.status === 'CLOSED') return { ...encounter };
      if (encounter.status !== 'TRIAGED') this.fail(409);
      Object.assign(encounter, { status: 'CLOSED', closedAt: new Date().toISOString(), version: encounter.version + 1 });
      return { ...encounter };
    }
    if (!record && key) {
      if (encounter.assignedTo !== this.actor.id) this.fail(403);
      const attempt = this.attempts.get(id + key);
      if (attempt) return attempt;
      if (encounter.status !== 'IN_TRIAGE' && encounter.status !== 'TRIAGED') this.fail(409);
      const result = this.fixture();
      if (body.decision && body.decision !== result.classificacaoRisco.cor && !body.decisionReason?.trim()) this.fail(400);
      const evaluation: Assessment = { id: crypto.randomUUID(), result, decision: body.decision, decisionReason: body.decisionReason, createdAt: new Date().toISOString(), professionalId: this.actor.id };
      this.assessments.set(id, [evaluation, ...triages]);
      this.attempts.set(id + key, evaluation);
      this.drafts.set(evaluation.id, { version: 0, approvedAt: null, content: { ...blankDraft } });
      encounter.status = 'TRIAGED';
      encounter.version++;
      return evaluation;
    }
    const draft = this.drafts.get(record);
    if (subresource !== 'sbar' || !draft || !triages.some(item => item.id === record)) this.fail(404);
    if (method === 'GET') return { ...draft };
    if (draft.version !== body.version || draft.approvedAt) this.fail(409);
    if (operation === 'generate') this.fail(503);
    if (operation === 'approve') draft.approvedAt = new Date().toISOString();
    if (method === 'PUT') draft.content = { situacao: body.content.situation, breveHistorico: body.content.background, avaliacao: body.content.assessment, recomendacao: body.content.recommendation };
    draft.version++;
    return { ...draft };
  }

  private fixture(): Result {
    return {
      classificacaoRisco: { cor: null, justificativa: 'Exemplo sintético de avaliação inconclusiva.', tempoAlvoMinutos: null, dadosClinicosAusentes: ['sinaisClinicos.PROLAPSO_CORDAO'], versaoProtocolo: 'demonstração' },
      sinaisAlerta: [], datacao: { dum: null, ultrassom: null, requerRevisao: false, diferencaDias: null },
      statusProcessamentoIa: 'INDISPONIVEL', checklistPreNatal: [], avisoClinico: 'Exemplo sintético para demonstração.'
    };
  }
}
