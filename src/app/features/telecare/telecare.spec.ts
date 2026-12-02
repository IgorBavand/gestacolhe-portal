import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { By } from '@angular/platform-browser';
import { of } from 'rxjs';
import { Confirmation } from '../../core/confirmation';
import { Portal } from '../../core/session';
import { EncounterComponent } from '../encounters/encounter';
import { LOAD_VIDEO, TelecareComponent } from './telecare';

describe('Teleatendimento', () => {
  const consultation = { id: 'consultation', status: 'READY', requestedAt: '2026-01-01T12:00:00Z', encounterId: 'encounter' };
  const unit = { id: 'unit', name: 'Unidade de teste', role: 'CLINICIAN', canProvideTelecare: true };

  it('shows the patient video and keeps the same clinical editor after leaving or closing the call', async () => {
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
      if (path.endsWith('/active')) return of(active);
      if (path.endsWith('/queue')) return of({ waiting: 1 });
      if (method === 'POST' && path.endsWith('/claim-next')) {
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
    const attend = Array.from(page.querySelectorAll('button')).find(button => button.textContent?.trim() === 'Atender por vídeo')!;
    expect(attend.disabled).toBeFalse();
    attend.click();
    for (let attempt = 0; attempt < 6; attempt++) await Promise.resolve();
    fixture.detectChanges();
    expect(request).toHaveBeenCalledWith('POST', '/units/unit/telecare/physician/claim-next');
    expect(request).toHaveBeenCalledWith('POST', '/units/unit/telecare/physician/consultation/start');
    expect(page.querySelector('.call-column [aria-labelledby="video-heading"]')?.hasAttribute('hidden')).toBeFalse();
    const clinical = fixture.debugElement.query(By.directive(EncounterComponent)).componentInstance as EncounterComponent;
    expect(clinical.panel).toBe('triage');
    clinical.triage!.form.controls.complaint.setValue('Queixa sintética ainda em edição');

    page.querySelector<HTMLButtonElement>('button[aria-label="Câmera"]')!.click();
    page.querySelector<HTMLButtonElement>('button[aria-label="Microfone"]')!.click();
    await component.connect();
    expect(sdk.createLocalTracks).not.toHaveBeenCalled();
    await component.toggleMedia('audio');
    expect(sdk.createLocalTracks).toHaveBeenCalledWith({ audio: true, video: false, logLevel: 'off' });
    expect(room.localParticipant.publishTrack).toHaveBeenCalledWith(localTrack);
    expect(component.microphone).toBeTrue();
    await component.toggleMedia('audio');
    expect(room.localParticipant.unpublishTrack).toHaveBeenCalledWith(localTrack);
    expect(component.microphone).toBeFalse();
    fixture.detectChanges();
    expect(sdk.connect).toHaveBeenCalledWith('test-video-token', jasmine.objectContaining({ name: 'room-sid' }));
    expect(page.querySelector('.call-column .video-stage video')).toBe(video);
    expect(page.querySelector('.clinical-column textarea')).toBeTruthy();
    expect(component.peerVideo).toBeTrue();

    component.disconnect();
    expect(stop).toHaveBeenCalled();
    expect(room.disconnect).toHaveBeenCalled();
    expect(video.isConnected).toBeFalse();
    expect(component.consultation?.status).toBe('READY');
    await component.action('close');
    fixture.detectChanges();
    expect(component.consultation?.status).toBe('CLOSED');
    expect(component.clinical).toBe(clinical);
    expect(clinical.triage?.form.controls.complaint.value).toBe('Queixa sintética ainda em edição');
  });

  it('joins the patient queue in the selected unit without opening a clinical record', async () => {
    const request = jasmine.createSpy('request').and.callFake((method: string) =>
      of(method === 'POST' ? { id: 'consultation', status: 'WAITING' } : null)
    );
    await TestBed.configureTestingModule({
      imports: [TelecareComponent],
      providers: [provideRouter([]), { provide: ActivatedRoute, useValue: { snapshot: { data: { role: 'patient' } } } },
        { provide: Portal, useValue: { patientUnits: [unit], request } }]
    }).compileComponents();
    const fixture = TestBed.createComponent(TelecareComponent);
    fixture.detectChanges();
    await Promise.resolve();
    await fixture.componentInstance.action('queue');
    expect(request).toHaveBeenCalledWith('POST', '/units/unit/telecare/patient/queue');
    expect(fixture.componentInstance.clinicalIds).toEqual([]);
  });
});
