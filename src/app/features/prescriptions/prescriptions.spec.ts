import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { of } from 'rxjs';
import { Portal } from '../../core/session';
import { PrescribedMedicine } from './prescription-pdf';
import { PrescriptionsComponent } from './prescriptions';

describe('Prescrições da consulta', () => {
  it('searches in the selector, loads more on scroll, and keeps draft medications private until sending', fakeAsync(() => {
    let draft = { version: 0, medications: [] as PrescribedMedicine[] };
    const request = jasmine.createSpy('records').and.callFake((method: string, path: string, body?: typeof draft) => {
      if (path.includes('/medications?')) {
        const laterPage = path.endsWith('offset=10');
        return of({ items: [{ id: laterPage ? 2 : 1, name: laterPage ? 'Outro do catálogo' : 'Medicamento do catálogo' }], hasMore: !laterPage });
      }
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
    const page = fixture.nativeElement as HTMLElement;
    const selector = page.querySelector<HTMLInputElement>('[role="combobox"]')!;
    expect(request.calls.allArgs().some(([, path]) => path.includes('/medications?'))).toBeFalse();
    selector.dispatchEvent(new FocusEvent('focus'));
    selector.value = 'Ácido';
    selector.dispatchEvent(new Event('input'));
    tick(250);
    fixture.detectChanges();
    const options = page.querySelector('[role="listbox"]')!;
    expect(options.querySelectorAll('[role="option"]').length).toBe(1);
    expect(request).not.toHaveBeenCalledWith('GET',
      '/encounters/encounter/prescriptions/medications?search=%C3%81cido&limit=10&offset=10');
    options.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    expect(request).toHaveBeenCalledWith('GET',
      '/encounters/encounter/prescriptions/medications?search=%C3%81cido&limit=10&offset=10');
    expect(options.querySelectorAll('[role="option"]').length).toBe(2);
    selector.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    selector.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(component.form.controls.medicine.value?.id).toBe(1);
    const fields = {
      medicine: { id: 1, name: 'Primeiro medicamento de teste' }, strength: 'Apresentação de teste',
      route: 'Via de teste', frequency: 'Frequência de teste', doseValue: 0.5, doseUnit: 'Unidade de teste',
      durationValue: 2, durationUnit: 'DAYS' as const, quantityValue: 1, quantityUnit: 'Unidade de teste', instructions: ''
    };
    component.form.setValue(fields);
    component.stepNumber(component.numericFields[2], 1);
    expect(component.form.controls.quantityValue.value).toBe(2);
    component.form.controls.durationValue.setValue(1.5);
    expect(component.form.invalid).toBeTrue();
    component.form.controls.durationValue.setValue(2);
    component.addMedication();
    component.form.setValue({ ...fields, medicine: { id: 2, name: 'Segundo medicamento de teste' } });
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
  }));
});
