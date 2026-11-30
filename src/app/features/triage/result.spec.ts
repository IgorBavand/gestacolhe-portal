import { TestBed } from '@angular/core/testing';
import { Result } from '../../core/models';
import { ResultComponent } from './result';

describe('Resultado da triagem', () => {
  it('identifies supplied alerts, uncertainty, dating estimates and protocol details', () => {
    const fixture = TestBed.configureTestingModule({ imports: [ResultComponent] }).createComponent(ResultComponent);
    const result: Result = {
      classificacaoRisco: {
        cor: null, justificativa: 'Dados sintéticos para teste.', tempoAlvoMinutos: null,
        dadosClinicosAusentes: ['sinaisClinicos.PROLAPSO_CORDAO', 'campoNovo'],
        versaoProtocolo: 'teste-1', regrasAcionadas: [{ id: 'teste', descricao: 'Regra sintética' }]
      },
      sinaisAlerta: ['Alerta sintético'], perguntasComplementares: ['Pergunta sintética'],
      avisoClinico: 'Aviso retornado pelo serviço.',
      datacao: {
        dum: { idadeGestacional: { semanas: 18, dias: 0 }, dppIso: '2027-05-01' },
        ultrassom: { idadeGestacional: { semanas: 20, dias: 0 }, dppIso: '2027-04-17' },
        diferencaDias: 14, requerRevisao: true
      },
      statusProcessamentoIa: 'INDISPONIVEL', checklistPreNatal: []
    };
    fixture.componentRef.setInput('result', result);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain('Classificação inconclusiva');
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('Alerta sintético');
    expect(page.textContent).toContain('Prolapso de cordão');
    expect(page.textContent).toContain('Referência técnica: campoNovo');
    expect(page.textContent).toContain('diferença de 14 dias');
    expect(page.textContent).toContain('01/05/2027');
    expect(page.textContent).toContain('17/04/2027');
    expect(page.textContent).toContain('Regra sintética');
    expect(page.textContent).toContain('Versão teste-1');
    expect(page.textContent).toContain('Pergunta sintética');
    expect(page.textContent).toContain('Aviso retornado pelo serviço.');
    expect(page.textContent).toContain('IA indisponível');
  });
});
