import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { Portal } from '../../core/session';
import { PrescribedMedicine } from './prescription-pdf';
import { PrescriptionsComponent } from './prescriptions';

describe('Prescrições da consulta', () => {
  it('saves medications as a draft and sends them together only when requested', () => {
    let draft = { version: 0, medications: [] as PrescribedMedicine[] };
    const request = jasmine.createSpy('records').and.callFake((method: string, path: string, body?: typeof draft) => {
      if (path.endsWith('/draft') && method === 'PUT') {
        draft = { version: draft.version + 1, medications: body!.medications };
      }
      if (path.endsWith('/draft')) return of(draft);
      if (method === 'POST') {
        draft = { version: draft.version + 1, medications: [] };
        return of({ id: 'prescription' });
      }
      return of([]);
    });
    TestBed.configureTestingModule({
      imports: [PrescriptionsComponent],
      providers: [{ provide: Portal, useValue: { records: request, unitPath: '/units/unit' } }]
    });
    const fixture = TestBed.createComponent(PrescriptionsComponent);
    fixture.componentRef.setInput('path', '/encounters/encounter');
    fixture.componentRef.setInput('canPrescribe', true);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const fields = {
      medicine: 'Primeiro medicamento de teste', strength: 'Apresentação de teste', dose: 'Dose de teste',
      route: 'Via de teste', frequency: 'Frequência de teste', duration: 'Duração de teste',
      quantity: 'Quantidade de teste', instructions: ''
    };
    component.form.setValue(fields);
    component.addMedication();
    component.form.setValue({ ...fields, medicine: 'Segundo medicamento de teste' });
    component.addMedication();
    expect(draft.medications.map(item => item.medicine))
      .toEqual(['Primeiro medicamento de teste', 'Segundo medicamento de teste']);
    expect(request.calls.allArgs().some(([method]) => method === 'POST')).toBeFalse();
    fixture.detectChanges();
    const buttons = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'));
    buttons.find(button => button.textContent?.trim() === 'Enviar prescrição')!.click();
    expect(request).toHaveBeenCalledWith('POST', '/encounters/encounter/prescriptions',
      { draftVersion: 2 }, jasmine.any(String));
    expect(component.draft?.medications).toEqual([]);
  });
});
