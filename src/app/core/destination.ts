import { uuidPattern } from './models';

const encounterRoute = new RegExp(`^/unidades/(${uuidPattern})/atendimentos/(${uuidPattern})$`);

export function encounterDestination(url: string) {
  const match = encounterRoute.exec(url);
  return match ? { unitId: match[1], encounterId: match[2] } : null;
}

export function internalDestination(url: unknown): string | undefined {
  return typeof url === 'string' && (['/fila', '/pacientes', '/equipe', '/teleatendimento/paciente', '/teleatendimento/medico'].includes(url) || encounterDestination(url)) ? url : undefined;
}
