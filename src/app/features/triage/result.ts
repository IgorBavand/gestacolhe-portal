import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { Result, risks, Risk } from '../../core/models';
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
      <h2>Classificação sugerida</h2>
      <div><span class="badge risk" [attr.data-risk]="data.classificacaoRisco.cor"><app-icon [name]="data.classificacaoRisco.cor ? icons[data.classificacaoRisco.cor] : 'help'"/>{{data.classificacaoRisco.cor ? labels[data.classificacaoRisco.cor] : 'Classificação inconclusiva'}}</span></div>
      <p>{{data.classificacaoRisco.justificativa}}</p>
      <p *ngIf="data.classificacaoRisco.tempoAlvoMinutos !== null"><strong>Tempo-alvo do protocolo</strong> {{data.classificacaoRisco.tempoAlvoMinutos === 0 ? 'Imediato' : data.classificacaoRisco.tempoAlvoMinutos + ' min'}}</p>
      <p *ngIf="decision"><strong>Decisão profissional</strong> {{labels[decision]}} <span *ngIf="reason">· {{reason}}</span></p>
      <div class="error" role="alert" *ngIf="data.sinaisAlerta.length"><strong>Sinais de alerta</strong><ul><li *ngFor="let warning of data.sinaisAlerta">{{warning}}</li></ul></div>
      <div *ngIf="data.classificacaoRisco.dadosClinicosAusentes.length"><strong>Dados clínicos ausentes</strong><ul><li *ngFor="let missing of data.classificacaoRisco.dadosClinicosAusentes">{{missing}}</li></ul></div>
      <div *ngIf="data.datacao.dum || data.datacao.ultrassom">
        <h3>Datação gestacional</h3>
        <p class="error" *ngIf="data.datacao.requerRevisao">Datação requer revisão <span *ngIf="data.datacao.diferencaDias !== null">· diferença de {{data.datacao.diferencaDias}} dias</span></p>
        <div class="form-grid">
          <div *ngIf="data.datacao.dum as estimate"><strong>DUM</strong><p>{{estimate.idadeGestacional.semanas}} sem. e {{estimate.idadeGestacional.dias}} dias · DPP {{estimate.dppIso | date:'dd/MM/yyyy':'UTC'}}</p></div>
          <div *ngIf="data.datacao.ultrassom as estimate"><strong>Ultrassom</strong><p>{{estimate.idadeGestacional.semanas}} sem. e {{estimate.idadeGestacional.dias}} dias · DPP {{estimate.dppIso | date:'dd/MM/yyyy':'UTC'}}</p></div>
        </div>
      </div>
      <p role="status">{{ai[data.statusProcessamentoIa]}}</p>
    </section>
  `
})
export class ResultComponent {
  @Input() result?: Result;
  @Input() decision?: Risk | null;
  @Input() reason?: string | null;
  labels = risks;
  ai = aiLabels;
  icons = { VERMELHO: 'octagon', LARANJA: 'alert', AMARELO: 'clock', VERDE: 'minus', AZUL: 'info' };
}
