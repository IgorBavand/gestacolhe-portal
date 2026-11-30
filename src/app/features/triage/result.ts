import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { Result, risks, Risk } from '../../core/models';
import { clinicalLabel } from './clinical-labels';
import { IconComponent } from '../../shared/icon';

export const aiLabels = {
  CONCLUIDO: 'Rascunho assistido disponível',
  INDISPONIVEL: 'IA indisponível. Resultado clínico disponível.',
  DISPENSADO_POR_PRIORIDADE: 'Resultado disponível. Gere o rascunho depois, se necessário.'
};
@Component({
  selector: 'app-result', standalone: true, imports: [CommonModule, IconComponent],
  template: `
    <section class="panel stack" *ngIf="result as data" aria-label="Resultado da avaliação">
      <h2 tabindex="-1">Classificação sugerida</h2>
      <div><span class="badge risk" [attr.data-risk]="data.classificacaoRisco.cor"><app-icon [name]="data.classificacaoRisco.cor ? icons[data.classificacaoRisco.cor] : 'help'"/>{{data.classificacaoRisco.cor ? labels[data.classificacaoRisco.cor] : 'Classificação inconclusiva'}}</span></div>
      <p>{{data.classificacaoRisco.justificativa}}</p>
      <p *ngIf="data.classificacaoRisco.tempoAlvoMinutos != null"><strong>Tempo-alvo do protocolo</strong> {{data.classificacaoRisco.tempoAlvoMinutos === 0 ? 'Imediato' : data.classificacaoRisco.tempoAlvoMinutos + ' min'}}</p>
      <p *ngIf="decision"><strong>Decisão profissional</strong> {{labels[decision]}} <span *ngIf="reason">· {{reason}}</span></p>
      <section class="stack" *ngIf="data.sinaisAlerta.length || data.classificacaoRisco.dadosClinicosAusentes.length || data.perguntasComplementares?.length">
        <h3>Alertas e dados para confirmar</h3>
        <div class="error" role="alert" *ngIf="data.sinaisAlerta.length"><strong><app-icon name="alert"/> Sinais de alerta</strong>
          <ul><li *ngFor="let warning of data.sinaisAlerta">{{label(warning) || warning}}</li></ul>
        </div>
        <details *ngIf="data.classificacaoRisco.dadosClinicosAusentes.length">
          <summary>Sinais a confirmar ({{data.classificacaoRisco.dadosClinicosAusentes.length}})</summary>
          <ul><li *ngFor="let missing of data.classificacaoRisco.dadosClinicosAusentes">
            {{label(missing) || 'Dado clínico a confirmar'}}
            <small *ngIf="!label(missing)">Referência técnica: {{missing}}</small>
          </li></ul>
        </details>
        <div *ngIf="data.perguntasComplementares?.length"><strong>Perguntas complementares</strong>
          <ul><li *ngFor="let question of data.perguntasComplementares">{{question}}</li></ul>
        </div>
      </section>
      <div *ngIf="data.datacao.dum || data.datacao.ultrassom">
        <h3>Datação gestacional</h3>
        <p class="notice" *ngIf="data.datacao.requerRevisao">Datação requer revisão <span *ngIf="data.datacao.diferencaDias !== null">· diferença de {{data.datacao.diferencaDias}} dias</span></p>
        <div class="form-grid">
          <div *ngIf="data.datacao.dum as estimate"><strong>DUM</strong><p>{{estimate.idadeGestacional.semanas}} sem. e {{estimate.idadeGestacional.dias}} dias · DPP {{estimate.dppIso | date:'dd/MM/yyyy':'UTC'}}</p></div>
          <div *ngIf="data.datacao.ultrassom as estimate"><strong>Ultrassom</strong><p>{{estimate.idadeGestacional.semanas}} sem. e {{estimate.idadeGestacional.dias}} dias · DPP {{estimate.dppIso | date:'dd/MM/yyyy':'UTC'}}</p></div>
        </div>
      </div>
      <div class="stack" *ngIf="data.classificacaoRisco.versaoProtocolo || data.classificacaoRisco.regrasAcionadas?.length || data.avisoClinico">
        <h3>Protocolo da avaliação</h3>
        <p *ngIf="data.classificacaoRisco.versaoProtocolo">Versão {{data.classificacaoRisco.versaoProtocolo}}</p>
        <details *ngIf="data.classificacaoRisco.regrasAcionadas?.length"><summary>Regras acionadas</summary>
          <ul><li *ngFor="let rule of data.classificacaoRisco.regrasAcionadas">{{rule.descricao}} <small>{{rule.id}}</small></li></ul>
        </details>
        <p *ngIf="data.avisoClinico">{{data.avisoClinico}}</p>
      </div>
      <p>{{ai[data.statusProcessamentoIa]}}</p>
    </section>
  `
})
export class ResultComponent {
  @Input() result?: Result;
  @Input() decision?: Risk | null;
  @Input() reason?: string | null;
  label = clinicalLabel;
  labels = risks;
  ai = aiLabels;
  icons = { VERMELHO: 'octagon', LARANJA: 'alert', AMARELO: 'clock', VERDE: 'minus', AZUL: 'info' };
}
