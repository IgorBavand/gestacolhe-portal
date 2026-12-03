import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { By } from '@angular/platform-browser';
import { of, throwError } from 'rxjs';
import { Confirmation } from '../../core/confirmation';
import { Portal } from '../../core/session';
import { EncounterComponent } from '../encounters/encounter';
import { LOAD_VIDEO, TelecareComponent } from './telecare';

describe('Teleatendimento', () => {
  const consultation = { id: 'consultation', status: 'READY', requestedAt: '2026-01-01T12:00:00Z', encounterId: 'encounter' };
  const unit = { id: 'unit', name: 'Unidade de teste', role: 'CLINICIAN', canProvideTelecare: true };

  for (const role of ['physician', 'patient']) {
    it('offers a return card for an existing consultation on login as ' + role, async () => {
      const request = jasmine.createSpy('request').and.callFake((_method: string, path: string) => {
        if (path.includes('/history?')) return of({ consultations: [], hasMore: false });
        if (path.endsWith('/queue')) return of({ waiting: 0, patients: [] });
        if (path.startsWith('/units/other/')) return of(null);
        return of({ ...consultation, canJoinVideo: false, canRejoinVideo: role === 'patient' });
      });
      await TestBed.configureTestingModule({
        imports: [TelecareComponent],
        providers: [provideRouter([]), { provide: ActivatedRoute, useValue: { snapshot: { data: { role } } } },
          { provide: Portal, useValue: { unit, patientUnits: [{ id: 'other', name: 'Outra unidade' }, unit], request } }]
      }).compileComponents();
      const fixture = TestBed.createComponent(TelecareComponent);
      const component = fixture.componentInstance;
      const connect = spyOn(component, 'connect').and.resolveTo();
      fixture.detectChanges();
      await new Promise(resolve => setTimeout(resolve, 0));
      fixture.detectChanges();

      const page = fixture.nativeElement as HTMLElement;
      const card = page.querySelector<HTMLElement>('.resume-consultation')!;
      expect(card.textContent).toContain(unit.name);
      expect(page.querySelector('dialog')?.open).toBeFalse();
      expect(connect).not.toHaveBeenCalled();
      card.querySelector('button')!.click();
      expect(connect).toHaveBeenCalledTimes(1);
    });
  }

  it('opens the clinical workspace on joining and closes the call with one control while preserving the editor', async () => {
    const video = document.createElement('video');
    spyOn(video, 'play').and.resolveTo();
    const remoteTrack = {
      kind: 'video', isEnabled: true, attach: () => video, detach: jasmine.createSpy('detach'),
      on: jasmine.createSpy('on'), removeListener: jasmine.createSpy('removeListener')
    };
    const participant = {
      tracks: new Map([['video', { track: remoteTrack }]]),
      on: jasmine.createSpy('on'), removeListener: jasmine.createSpy('removeListener')
    };
    const room = {
      participants: new Map([['patient', participant]]),
      on: jasmine.createSpy('on'), removeAllListeners: jasmine.createSpy('removeAllListeners'),
      disconnect: jasmine.createSpy('disconnect'),
      localParticipant: { publishTrack: jasmine.createSpy('publishTrack').and.resolveTo(), unpublishTrack: jasmine.createSpy('unpublishTrack') }
    };
    const stop = jasmine.createSpy('stop');
    const localTrack = { kind: 'audio', stop, detach: () => [] };
    const sdk = { createLocalTracks: jasmine.createSpy('createLocalTracks').and.resolveTo([localTrack]), connect: jasmine.createSpy('connect').and.resolveTo(room) };
    let active: typeof consultation | null = null;
    const request = jasmine.createSpy('request').and.callFake((method: string, path: string) => {
      if (path.startsWith('/units/unit/telecare/physician/history?')) return of({
        hasMore: false, consultations: [{
          id: 'previous-consultation', unitId: unit.id, unitName: unit.name, status: 'CLOSED',
          patientName: 'Paciente do histórico', encounterId: 'previous-encounter', requestedAt: consultation.requestedAt,
          finishedAt: '2026-01-01T12:40:00Z'
        }]
      });
      if (path.endsWith('/active')) return of(active);
      if (path.endsWith('/queue')) return of({ waiting: 2, patients: [
        { id: 'someone-else', fullName: 'Outra paciente', birthDate: '1995-05-20', requestedAt: consultation.requestedAt },
        { id: 'consultation', fullName: 'Paciente selecionada', birthDate: '1995-05-20', requestedAt: consultation.requestedAt }
      ] });
      if (method === 'POST' && path.endsWith('/consultation/claim')) {
        active = { ...consultation, status: 'PREPARING', encounterId: '' };
        return of(active);
      }
      if (method === 'POST' && path.endsWith('/consultation/start')) {
        active = consultation;
        return of(active);
      }
      if (path.endsWith('/video-token')) return of({ token: 'test-video-token', roomSid: 'room-sid' });
      if (method === 'POST' && path.endsWith('/close')) {
        active = null;
        return of({ ...consultation, status: 'CLOSED' });
      }
      throw new Error('Unexpected telecare request: ' + path);
    });
    const records = jasmine.createSpy('records').and.callFake((_method: string, path: string) => {
      if (path.startsWith('/encounters/encounter/assessment-history?')) return of([{
        id: 'previous-assessment', createdAt: '2025-12-01T12:00:00Z',
        result: {
          classificacaoRisco: { cor: 'VERDE', justificativa: 'Resultado da consulta anterior', dadosClinicosAusentes: [] },
          sinaisAlerta: [], datacao: {}, statusProcessamentoIa: 'INDISPONIVEL'
        }
      }]);
      if (path.startsWith('/encounters/encounter?')) return of({
        encounter: { id: 'encounter', patientId: 'patient', assignedTo: 'clinician', version: 0, status: 'IN_TRIAGE' },
        triages: []
      });
      if (path === '/patients/patient') return of({ id: 'patient', fullName: 'Paciente sintética', birthDate: '1995-05-20' });
      throw new Error('Unexpected clinical request: ' + path);
    });
    await TestBed.configureTestingModule({
      imports: [TelecareComponent],
      providers: [provideRouter([]), { provide: ActivatedRoute, useValue: { snapshot: { data: { role: 'physician' } } } },
        { provide: Portal, useValue: { unit, session: { professional: { id: 'clinician' } }, request, records } },
        { provide: LOAD_VIDEO, useValue: () => Promise.resolve(sdk) },
        { provide: Confirmation, useValue: { ask: () => Promise.resolve(true) } }]
    }).compileComponents();
    const fixture = TestBed.createComponent(TelecareComponent);
    fixture.detectChanges();
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const page = fixture.nativeElement as HTMLElement;
    const consultationDetails = page.querySelector<HTMLDetailsElement>('.consultation-history details')!;
    expect(consultationDetails.open).toBeFalse();
    consultationDetails.querySelector('summary')!.click();
    expect(consultationDetails.open).toBeTrue();
    expect(consultationDetails.textContent).toContain('Paciente do histórico');
    expect(consultationDetails.textContent).toContain('Encerramento');
    expect(consultationDetails.querySelector('a')?.getAttribute('href')).toBe('/unidades/unit/atendimentos/previous-encounter');
    const attend = Array.from(page.querySelectorAll('button')).find(button => button.textContent?.trim() === 'Atender por vídeo')!;
    expect(attend.disabled).toBeTrue();
    page.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].click();
    fixture.detectChanges();
    expect(attend.disabled).toBeFalse();
    component.camera = false;
    component.microphone = false;
    attend.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(request).toHaveBeenCalledWith('POST', '/units/unit/telecare/physician/consultation/claim');
    expect(request).toHaveBeenCalledWith('POST', '/units/unit/telecare/physician/consultation/start');
    expect(page.querySelector('.call-column [aria-labelledby="video-heading"]')?.hasAttribute('hidden')).toBeFalse();
    expect(page.querySelector('h1')?.textContent).toBe('Atendimento por vídeo');
    expect(sdk.connect).toHaveBeenCalledTimes(1);
    expect(sdk.createLocalTracks).not.toHaveBeenCalled();
    await component.toggleMedia('audio');
    expect(sdk.createLocalTracks).toHaveBeenCalledWith({ audio: true, video: false, logLevel: 'off' });
    expect(room.localParticipant.publishTrack).toHaveBeenCalledWith(localTrack);
    expect(component.microphone).toBeTrue();
    await component.toggleMedia('audio');
    expect(room.localParticipant.unpublishTrack).toHaveBeenCalledWith(localTrack);
    expect(component.microphone).toBeFalse();
    fixture.detectChanges();
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
    expect(page.querySelector('h1')?.textContent).toBe('Atendimento por vídeo');
    expect(page.querySelector('.with-record > .call-column + .clinical-column')).not.toBeNull();
    const layout = page.querySelector('.with-record')!.getBoundingClientRect();
    const callPane = page.querySelector('.call-column')!.getBoundingClientRect();
    const recordPane = page.querySelector('.clinical-column')!.getBoundingClientRect();
    if (window.matchMedia('(max-width: 640px) and (orientation: portrait)').matches) {
      expect(callPane.height).toBeCloseTo(layout.height / 2, 0);
      expect(recordPane.top).toBeCloseTo(callPane.bottom, 0);
    } else {
      expect(callPane.width).toBeCloseTo(layout.width / 2, 0);
      expect(recordPane.left).toBeCloseTo(callPane.right, 0);
    }
    const clinical = fixture.debugElement.query(By.directive(EncounterComponent)).componentInstance as EncounterComponent;
    expect(clinical.panel).toBe('triage');
    clinical.triage!.form.controls.complaint.setValue('Queixa sintética ainda em edição');
    page.querySelector<HTMLButtonElement>('button[aria-label="Avaliações"]')!.click();
    fixture.detectChanges();
    expect(clinical.assessments).toEqual([]);
    const history = page.querySelector('[aria-labelledby="assessment-history"]')!;
    history.querySelector('button')!.click();
    fixture.detectChanges();
    expect(page.textContent).toContain('Resultado da consulta anterior');
    expect(clinical.active).toBeUndefined();
    clinical.show('triage');
    fixture.detectChanges();
    expect(sdk.connect).toHaveBeenCalledWith('test-video-token', jasmine.objectContaining({ name: 'room-sid' }));
    expect(page.querySelector('.call-column .video-stage video')).toBe(video);
    expect(page.querySelector('.clinical-column textarea')).toBeTruthy();
    expect(component.peerVideo).toBeTrue();

    const closeButtons = page.querySelectorAll<HTMLButtonElement>('button[aria-label="Encerrar sala"]');
    expect(closeButtons.length).toBe(1);
    expect(closeButtons[0].querySelector('app-icon')).not.toBeNull();
    expect(Array.from(page.querySelectorAll('button')).some(button => button.textContent?.trim() === 'Sair do vídeo')).toBeFalse();
    closeButtons[0].click();
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
    expect(request).toHaveBeenCalledWith('POST', '/units/unit/telecare/physician/consultation/close');
    expect(stop).toHaveBeenCalled();
    expect(room.disconnect).toHaveBeenCalled();
    expect(video.isConnected).toBeFalse();
    expect(component.consultation?.status).toBe('CLOSED');
    expect(component.clinical).toBe(clinical);
    expect(clinical.triage?.form.controls.complaint.value).toBe('Queixa sintética ainda em edição');
    const canLeave = spyOn(clinical, 'canLeave').and.resolveTo(false);
    await component.returnToVideoQueue();
    expect(component.clinical).toBe(clinical);
    canLeave.and.resolveTo(true);
    await component.returnToVideoQueue();
    fixture.detectChanges();
    expect(page.querySelector('h1')?.textContent).toBe('Teleatendimento');
    expect(fixture.debugElement.query(By.directive(EncounterComponent))).toBeNull();
  });

  it('alerts the patient and checks current availability when the patient tries to join', async () => {
    const tone = { frequency: { value: 0 }, connect: () => {}, start: jasmine.createSpy('start'), stop: () => {} };
    const gain = { connect: () => {}, gain: { setValueAtTime: () => {}, linearRampToValueAtTime: () => {} } };
    const audio = { state: 'running', currentTime: 0, createOscillator: () => tone, createGain: () => gain, close: () => Promise.resolve() };
    spyOn(window, 'AudioContext').and.returnValue(audio as unknown as AudioContext);
    let status: string | null = null;
    let reportedPhysicianPresence = false;
    let physicianConnected = false;
    let videoStatusUnavailable = false;
    const tokenPath = '/units/unit/telecare/patient/consultation/video-token';
    const request = jasmine.createSpy('request').and.callFake((_method: string, path: string) => {
      if (path.startsWith('/telecare/patient/history?')) {
        const nextPage = path.endsWith('offset=10');
        return of({ hasMore: !nextPage, consultations: [{
          id: nextPage ? 'older-consultation' : 'completed-consultation',
          status: nextPage ? 'CANCELLED' : 'CLOSED',
          unitId: 'unit',
          unitName: nextPage ? 'Unidade de referência' : 'Unidade de teste',
          hasPrescriptions: !nextPage,
          physicianName: nextPage ? null : 'Médico de teste',
          finishedAt: '2025-11-28T12:30:00Z',
          requestedAt: '2025-11-28T12:00:00Z'
        }] });
      }
      if (path === '/units/unit/telecare/patient/completed-consultation/prescriptions') {
        return of([{
          id: 'prescription', issuedAt: '2025-11-28T12:00:00Z',
          medications: [{ medicine: 'Medicamento sintético', strength: 'Apresentação de teste' }]
        }]);
      }
      if (path === '/units/unit/telecare/patient/consultation/prescriptions') {
        return of([{
          id: 'current-prescription', issuedAt: '2025-11-28T12:00:00Z',
          medications: [{ medicine: 'Receita da consulta atual', strength: 'Apresentação de teste' }]
        }]);
      }
      if (path === tokenPath) return physicianConnected
        ? of({ token: 'patient-token', roomSid: 'room-sid' })
        : throwError(() => new HttpErrorResponse({ status: 409 }));
      if (path === '/units/unit/telecare/patient/consultation/cancel') status = 'CLOSED';
      return of(status ? { id: 'consultation', status, canJoinVideo: reportedPhysicianPresence, videoStatusUnavailable } : null);
    });
    const room = { participants: new Map(), on: jasmine.createSpy('on'),
      removeAllListeners: jasmine.createSpy('removeAllListeners'), disconnect: jasmine.createSpy('disconnect') };
    const download = jasmine.createSpy('download').and.returnValue(of(new Blob(['%PDF-'], { type: 'application/pdf' })));
    const loadVideo = jasmine.createSpy('loadVideo').and.resolveTo({
      createLocalTracks: jasmine.createSpy('createLocalTracks').and.resolveTo([]),
      connect: jasmine.createSpy('connect').and.resolveTo(room)
    });
    await TestBed.configureTestingModule({
      imports: [TelecareComponent],
      providers: [provideRouter([]), { provide: ActivatedRoute, useValue: { snapshot: { data: { role: 'patient' } } } },
        { provide: Portal, useValue: { patientUnits: [unit], request, download } },
        { provide: LOAD_VIDEO, useValue: loadVideo }]
    }).compileComponents();
    const fixture = TestBed.createComponent(TelecareComponent);
    fixture.detectChanges();
    await Promise.resolve();
    const page = fixture.nativeElement as HTMLElement;
    const urgentBanner = page.querySelector<HTMLButtonElement>('.urgent-care-banner')!;
    const urgentCare = page.querySelector<HTMLElement>('#patient-urgent-care')!;
    expect(urgentBanner.textContent).toContain('Entrar em atendimento de urgência');
    expect(urgentBanner.querySelector('app-icon')).not.toBeNull();
    expect(urgentBanner.getAttribute('aria-expanded')).toBe('false');
    expect(urgentCare.hidden).toBeTrue();
    urgentBanner.click();
    fixture.detectChanges();
    expect(urgentBanner.getAttribute('aria-expanded')).toBe('true');
    expect(urgentCare.hidden).toBeFalse();
    expect(request).not.toHaveBeenCalledWith('POST', '/units/unit/telecare/patient/queue');
    status = 'WAITING';
    const queueButton = Array.from(urgentCare.querySelectorAll('button')).find(button => button.textContent?.trim() === 'Entrar na fila')!;
    queueButton.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(request).toHaveBeenCalledWith('POST', '/units/unit/telecare/patient/queue');
    expect(fixture.componentInstance.clinicalIds).toEqual([]);
    fixture.detectChanges();
    expect(page.querySelector('h1')?.textContent).toBe('Portal da gestante');
    const history = page.querySelector('.consultation-history')!;
    expect(history.textContent).toContain('Concluída');
    const consultationDetails = history.querySelector<HTMLDetailsElement>('details')!;
    expect(consultationDetails.open).toBeFalse();
    consultationDetails.querySelector('summary')!.click();
    expect(consultationDetails.open).toBeTrue();
    expect(consultationDetails.textContent).toContain('Médico de teste');
    expect(consultationDetails.textContent).toContain('Encerramento');
    history.querySelector<HTMLButtonElement>('app-patient-prescriptions button')!.click();
    fixture.detectChanges();
    const downloadButton = history.querySelector<HTMLButtonElement>('[aria-label="Baixar PDF de Medicamento sintético"]')!;
    const saveFile = spyOn(HTMLAnchorElement.prototype, 'click');
    downloadButton.click();
    await Promise.resolve();
    expect(download).toHaveBeenCalledWith('/units/unit/telecare/patient/completed-consultation/prescriptions/prescription/pdf');
    expect(saveFile).toHaveBeenCalled();
    history.querySelectorAll<HTMLButtonElement>('nav button')[1].click();
    fixture.detectChanges();
    expect(history.textContent).toContain('Unidade de referência');
    expect(history.textContent).toContain('Cancelada');
    expect(history.textContent).toContain('Página 2');
    const dialog = page.querySelector<HTMLDialogElement>('dialog')!;
    const videoPanel = page.querySelector<HTMLElement>('.call-video')!;
    const joinButton = () => page.querySelector<HTMLButtonElement>('button[aria-label="Entrar na videochamada"]');
    expect(page.textContent).toContain('Você está na fila.');
    expect(videoPanel.hidden).toBeTrue();
    expect(dialog.open).toBeFalse();
    expect(page.textContent).not.toContain('Ativar alerta sonoro');
    expect(tone.start).not.toHaveBeenCalled();
    status = 'PREPARING';
    await fixture.componentInstance.refresh();
    fixture.detectChanges();
    expect(page.textContent).toContain('O médico está preparando a sala.');
    expect(urgentCare.textContent).toContain('Sair da espera');
    expect(dialog.open).toBeFalse();
    expect(joinButton()).toBeNull();
    status = 'READY';
    await fixture.componentInstance.refresh();
    fixture.detectChanges();
    expect(dialog.open).toBeFalse();
    expect(joinButton()).toBeNull();
    reportedPhysicianPresence = true;
    await fixture.componentInstance.refresh();
    fixture.detectChanges();
    expect(dialog.open).toBeTrue();
    expect(videoPanel.hidden).toBeTrue();
    dialog.querySelector('button')!.click();
    await fixture.componentInstance.refresh();
    fixture.detectChanges();
    expect(dialog.open).toBeFalse();
    expect(joinButton()?.disabled).toBeFalse();
    reportedPhysicianPresence = false;
    await fixture.componentInstance.connect();
    expect(request).toHaveBeenCalledWith('POST', tokenPath);
    expect(loadVideo).not.toHaveBeenCalled();
    expect(fixture.componentInstance.error).toContain('O médico ainda não está conectado');
    physicianConnected = true;
    fixture.detectChanges();
    expect(joinButton()?.disabled).toBeFalse();
    await fixture.componentInstance.connect();
    fixture.detectChanges();
    expect(loadVideo).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.room).toBe(room as unknown as typeof fixture.componentInstance.room);
    expect(videoPanel.hidden).toBeFalse();
    const documents = page.querySelector<HTMLElement>('.with-record > .call-column + .patient-documents')!;
    expect(documents.querySelector('h2')?.textContent).toContain('Documentos');
    expect(documents.querySelector('[aria-label="Baixar PDF de Receita da consulta atual"]')).not.toBeNull();
    expect(request).toHaveBeenCalledWith('GET', '/units/unit/telecare/patient/consultation/prescriptions');
    expect(page.querySelector('.patient-heading')).toBeNull();
    expect(tone.start).toHaveBeenCalledTimes(3);
    await new Promise(resolve => setTimeout(resolve, 0));
    fixture.componentInstance.disconnect();
    videoStatusUnavailable = true;
    await fixture.componentInstance.refresh();
    fixture.detectChanges();
    expect(urgentCare.textContent).toContain('O serviço de vídeo está temporariamente indisponível.');
    const leave = Array.from(urgentCare.querySelectorAll('button')).find(button => button.textContent?.trim() === 'Sair da espera')!;
    leave.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(request).toHaveBeenCalledWith('POST', '/units/unit/telecare/patient/consultation/cancel');
    expect(videoPanel.hidden).toBeTrue();
    expect(urgentCare.textContent).toContain('A sala foi encerrada.');
    const queueAgain = Array.from(urgentCare.querySelectorAll('button')).find(button => button.textContent?.trim() === 'Entrar na fila');
    expect(queueAgain?.disabled).toBeFalse();
    expect(request.calls.allArgs().filter(([method, path]) =>
      method === 'POST' && path === '/units/unit/telecare/patient/queue').length).toBe(1);
  });
});
