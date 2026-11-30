export const signs = [
  ['CONVULSAO_OU_ECLAMPSIA', 'Convulsão ou eclâmpsia'], ['INSTABILIDADE_HEMODINAMICA', 'Instabilidade hemodinâmica'],
  ['HEMORRAGIA_GRAVE', 'Hemorragia grave'], ['PROLAPSO_CORDAO', 'Prolapso de cordão'],
  ['BRADICARDIA_FETAL_GRAVE', 'Bradicardia fetal grave'], ['IMINENCIA_ECLAMPSIA', 'Iminência de eclâmpsia'],
  ['CEFALEIA_INTENSA', 'Cefaleia intensa'], ['ALTERACOES_VISUAIS', 'Alterações visuais ou escotomas'],
  ['DOR_EPIGASTRICA', 'Dor epigástrica'], ['SANGRAMENTO_MODERADO_OU_INTENSO', 'Sangramento moderado ou intenso'],
  ['REDUCAO_MOVIMENTOS_FETAIS_RELEVANTE', 'Redução relevante de movimentos fetais'],
  ['SUSPEITA_PERDA_LIQUIDO', 'Suspeita de perda de líquido amniótico'], ['TRABALHO_PARTO_ATIVO', 'Trabalho de parto ativo'],
  ['FEBRE_RELEVANTE', 'Febre relevante no contexto clínico']
] as const;

export const measureLabels = {
  systolic: 'PA sistólica (mmHg)', diastolic: 'PA diastólica (mmHg)',
  heartRate: 'Frequência cardíaca (bpm)', temperature: 'Temperatura (°C)'
};

const dataLabels: Record<string, string> = {
  queixaPrincipal: 'Queixa principal', paSistolica: measureLabels.systolic, paDiastolica: measureLabels.diastolic,
  frequenciaCardiaca: measureLabels.heartRate, temperatura: measureLabels.temperature, tipoDemanda: 'Tipo de demanda',
  dumIso: 'Data da última menstruação', dataUltrassomIso: 'Data do ultrassom', igUltrassomSemanas: 'Semanas no ultrassom',
  igUltrassomDias: 'Dias no ultrassom', idadeGestacional: 'Idade gestacional'
};
const signLabels = new Map<string, string>(signs);

export function clinicalLabel(key: string): string | undefined {
  const sign = key.startsWith('sinaisClinicos.') ? key.slice('sinaisClinicos.'.length) : key;
  return signLabels.get(sign) || dataLabels[key];
}
