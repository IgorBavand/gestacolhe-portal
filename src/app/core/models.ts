export type Role = 'ADMIN' | 'CLINICIAN';
export type Status = 'WAITING' | 'IN_TRIAGE' | 'TRIAGED' | 'CLOSED';
export const statuses: Record<Status, string> = {
  WAITING: 'Em espera', IN_TRIAGE: 'Em triagem', TRIAGED: 'Triado', CLOSED: 'Encerrado'
};
export interface Unit { id: string; name: string; role: Role; canProvideTelecare?: boolean }
export interface Session { professional: { id: string; displayName: string }; units: Unit[] }
export interface Patient { id: string; fullName: string; birthDate: string }
export interface Encounter { id: string; patientId: string; status: Status; assignedTo: string | null; openedAt: string; closedAt: string | null; version: number }
export interface Details { encounter: Encounter; triages: Assessment[] }
export interface Professional { id: string; displayName: string; council: string | null; registration: string | null; registrationRegion: string | null; role: Role; active: boolean }
export const risks = { VERMELHO: 'Atendimento imediato', LARANJA: 'Muito urgente', AMARELO: 'Urgente', VERDE: 'Pouco urgente', AZUL: 'Não urgente' };
export type Risk = keyof typeof risks;
export interface Assessment { id: string; result: Result; decision: Risk | null; decisionReason: string | null; createdAt: string; professionalId: string }
interface Estimate { idadeGestacional: { semanas: number; dias: number }; dppIso: string }
export interface Result {
  classificacaoRisco: { cor: Risk | null; justificativa: string; tempoAlvoMinutos: number | null; dadosClinicosAusentes: string[]; regrasAcionadas?: { id: string; descricao: string }[]; versaoProtocolo?: string };
  sinaisAlerta: string[];
  perguntasComplementares?: string[];
  avisoClinico?: string;
  datacao: { dum: Estimate | null; ultrassom: Estimate | null; diferencaDias: number | null; requerRevisao: boolean };
  statusProcessamentoIa: 'CONCLUIDO' | 'INDISPONIVEL' | 'DISPENSADO_POR_PRIORIDADE';
  checklistPreNatal: { item: { id: string; nome: string }; situacao: string }[];
}
export interface SbarContent { situation: string; background: string; assessment: string; recommendation: string }
export interface Draft { version: number; approvedAt: string | null; content: { situacao: string; breveHistorico: string; avaliacao: string; recomendacao: string } }
export const prenatalLabels: Record<string, string> = {
  AVALIAR_INDICACAO: 'Avaliar indicação', HISTORICO_DESCONHECIDO: 'Histórico desconhecido',
  REALIZADO_INFORMADO: 'Realizado informado', PENDENTE_CONFIRMADO: 'Pendência confirmada',
  DESCONHECIDO: 'Histórico desconhecido', REALIZADO: 'Realizado informado', NAO_REALIZADO: 'Não realizado informado'
};
export const uuidPattern = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
export function isoDate(value: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) return null;
  const iso = [match[3], match[2], match[1]].join('-');
  const date = new Date(iso);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === iso ? iso : null;
}
