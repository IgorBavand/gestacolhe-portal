import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

export interface ConfirmationRequest {
  title: string;
  description: string;
  accept: string;
  cancel: string;
  resolve(value: boolean): void;
}

@Injectable({ providedIn: 'root' })
export class Confirmation {
  readonly requests = new Subject<ConfirmationRequest>();

  ask(title: string, description: string, accept = 'Descartar alterações', cancel = 'Continuar editando') {
    return new Promise<boolean>(resolve => this.requests.next({ title, description, accept, cancel, resolve }));
  }

  discard() {
    return this.ask('Descartar alterações?', 'As alterações em edição serão perdidas.');
  }
}
