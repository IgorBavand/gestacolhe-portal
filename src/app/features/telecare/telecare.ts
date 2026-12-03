import { HttpErrorResponse } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { Component, ElementRef, HostBinding, HostListener, inject, InjectionToken, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom, interval, Subscription } from 'rxjs';
import { EncounterComponent } from '../encounters/encounter';
import { PatientPrescriptionsComponent } from '../prescriptions/patient-prescriptions';
import { Confirmation } from '../../core/confirmation';
import { message, Portal } from '../../core/session';
import { IconComponent } from '../../shared/icon';
import type { LocalTrack, RemoteParticipant, RemoteTrack, Room } from 'twilio-video';

type Status = 'WAITING' | 'PREPARING' | 'READY' | 'CLOSING' | 'CLOSED' | 'CANCELLED';
interface Consultation {
  id: string;
  status: Status;
  requestedAt: string;
  encounterId?: string | null;
  canJoinVideo?: boolean;
  canRejoinVideo?: boolean;
  hasPrescriptions?: boolean;
  videoStatusUnavailable?: boolean;
}
interface WaitingPatient { id: string; fullName: string; birthDate: string; requestedAt: string }
interface VideoAccess { roomSid: string; token: string; expiresAt: string }
interface ConsultationSummary {
  id: string;
  unitId: string;
  unitName: string;
  status: 'CLOSED' | 'CANCELLED';
  requestedAt: string;
  hasPrescriptions?: boolean;
  finishedAt?: string | null;
  physicianName?: string | null;
  patientName?: string;
  encounterId?: string;
}
interface ConsultationHistory { consultations: ConsultationSummary[]; hasMore: boolean }

export const LOAD_VIDEO = new InjectionToken<() => Promise<Pick<typeof import('twilio-video'), 'connect' | 'createLocalTracks'>>>(
  'Twilio Video loader', { providedIn: 'root', factory: () => () => import('twilio-video') }
);

@Component({
  selector: 'app-telecare',
  standalone: true,
  imports: [CommonModule, RouterLink, IconComponent, EncounterComponent, PatientPrescriptionsComponent],
  templateUrl: './telecare.html',
  styleUrls: ['./telecare.scss', './telecare-patient.scss']
})
export class TelecareComponent implements OnInit, OnDestroy {
  @ViewChild(EncounterComponent) clinical?: EncounterComponent;
  @ViewChild('localMedia', { static: true }) localMedia!: ElementRef<HTMLElement>;
  @ViewChild('remoteMedia', { static: true }) remoteMedia!: ElementRef<HTMLElement>;
  @ViewChild('patientEntryDialog', { static: true }) patientEntryDialog!: ElementRef<HTMLDialogElement>;
  readonly physician = this.route.snapshot.data['role'] === 'physician';
  readonly units = this.physician ? [] : this.portal.patientUnits || [];
  consultation: Consultation | null = null;
  unitId = this.physician ? (this.portal.unit?.id || '') : this.units.length === 1 ? this.units[0].id : '';
  waiting = 0;
  waitingPatients: WaitingPatient[] = [];
  selectedPatientId?: string;
  urgentCareOpen = false;
  history: ConsultationSummary[] = [];
  historyLoading = false;
  historyError = '';
  historyOffset = 0;
  historyHasMore = false;
  readonly historyPageSize = 10;
  private historyRequest?: Subscription;

  get canJoinVideo() {
    return this.consultation?.status === 'READY' &&
      (this.physician || (this.consultation.canJoinVideo === true && !this.statusError));
  }

  get patientConsultationActive() {
    const status = this.consultation?.status;
    return !this.physician && !!status && status !== 'CLOSED' && status !== 'CANCELLED';
  }

  get patientCanAttemptJoin() {
    const call = this.consultation;
    return call?.status === 'READY' && (call.canRejoinVideo === true || this.promptedPatientCalls.has(call.id));
  }

  get showResumeCard() {
    const status = this.consultation?.status;
    return !this.room && (status === 'PREPARING' || status === 'READY') &&
      (this.physician ? !this.inClinicalWorkspace : !this.urgentCareOpen);
  }

  async resumeConsultation() {
    if (this.busy || !this.showResumeCard) return;
    if (this.physician) {
      if (this.consultation?.status === 'PREPARING') await this.action('start');
      else await this.connect();
      return;
    }
    this.urgentCareOpen = true;
    void this.enableAlertSound();
    if (this.consultation && (this.canJoinVideo || this.patientCanAttemptJoin)) {
      this.promptedPatientCalls.add(this.consultation.id);
      await this.connect();
    }
  }

  get selectedPatient() { return this.waitingPatients.find(patient => patient.id === this.selectedPatientId); }
  trackWaitingPatient(_index: number, patient: WaitingPatient) { return patient.id; }
  busy = false;
  camera = true;
  microphone = true;
  changingMedia = false;
  private alertAudio?: AudioContext;
  private announcedCallId?: string;
  private readonly promptedPatientCalls = new Set<string>();
  peerConnected = false;
  peerVideo = false;
  playbackBlocked = false;
  private remoteVideo = new Set<RemoteTrack>();
  private participantCleanup = new Map<RemoteParticipant, () => void>();
  room?: Room;
  error = '';
  connectionNote = '';
  statusError = '';
  checkedQueue = false;
  queueError = '';
  get selectedUnitName() {
    return this.physician ? this.portal.unit?.name : this.units.find(unit => unit.id === this.unitId)?.name;
  }
  private tracks: LocalTrack[] = [];
  private pendingConnection?: ReturnType<typeof import('twilio-video')['connect']>;
  private timer?: Subscription;
  private destroyed = false;
  private refreshing = false;
  private readonly loadVideo = inject(LOAD_VIDEO);
  private revision = 0;
  private expectedEncounter?: string;
  private openedEncounter?: string;

  constructor(public portal: Portal, private route: ActivatedRoute, private confirmation: Confirmation, private router: Router) {
    const encounterId = router.getCurrentNavigation()?.extras.state?.['encounterId'];
    if (this.physician && typeof encounterId === 'string') this.expectedEncounter = encounterId;
  }
  canLeave() { return this.clinical?.canLeave() ?? true; }
  trackClinical(_index: number, id: string) { return id; }
  get inClinicalWorkspace() {
    return this.physician && !!this.openedEncounter && this.consultation?.encounterId === this.openedEncounter;
  }

  @HostBinding('class.patient-room')
  get patientInCall() { return !this.physician && !!this.room; }

  get inRoomWorkspace() { return this.inClinicalWorkspace || this.patientInCall; }

  get clinicalIds() {
    return this.inClinicalWorkspace && this.openedEncounter ? [this.openedEncounter] : [];
  }

  get canReturnToVideoQueue() {
    return this.inClinicalWorkspace && (this.consultation?.status === 'CLOSED' || this.consultation?.status === 'CANCELLED');
  }

  async returnToVideoQueue() {
    if (!this.canReturnToVideoQueue || !await this.canLeave()) return;
    if (!this.canReturnToVideoQueue || this.busy || this.destroyed) return;
    this.openedEncounter = undefined;
    this.error = '';
    void this.refresh();
  }
  private get base() { return '/units/' + encodeURIComponent(this.unitId) + '/telecare/' + (this.physician ? 'physician' : 'patient'); }

  ngOnInit() {
    this.loadHistory();
    if (!this.physician && !this.unitId && this.units.length) void this.findPatientConsultation();
    else void this.refresh();
    this.timer = interval(5000).subscribe(() => void this.refresh());
  }

  private async findPatientConsultation() {
    const revision = this.revision;
    const results = await Promise.allSettled(this.units.map(async unit => ({
      unitId: unit.id,
      consultation: await firstValueFrom(this.portal.request<Consultation | null>('GET',
        '/units/' + encodeURIComponent(unit.id) + '/telecare/patient/active'))
    })));
    if (!this.isCurrent(revision) || this.unitId) return;
    const active = results.flatMap(result => {
      if (result.status !== 'fulfilled') return [];
      const { consultation } = result.value;
      return consultation && consultation.status !== 'CLOSED' && consultation.status !== 'CANCELLED' ? [result.value] : [];
    });
    const match = active.find(item => item.consultation?.status === 'READY' || item.consultation?.status === 'PREPARING') ?? active[0];
    if (!match) return;
    this.unitId = match.unitId;
    this.consultation = match.consultation;
    this.updatePatientEntryPrompt();
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.timer?.unsubscribe();
    this.historyRequest?.unsubscribe();
    if (this.alertAudio) void this.alertAudio.close().catch(() => {});
    this.disconnect();
  }

  loadHistory(offset = this.historyOffset) {
    this.historyRequest?.unsubscribe();
    this.historyLoading = true;
    this.historyError = '';
    const query = '?limit=' + this.historyPageSize + '&offset=' + offset;
    const path = this.physician ? this.base + '/history' : '/telecare/patient/history';
    this.historyRequest = this.portal.request<ConsultationHistory>('GET', path + query).subscribe({
      next: result => {
        this.history = result.consultations;
        this.historyHasMore = result.hasMore;
        this.historyOffset = offset;
        this.historyLoading = false;
      },
      error: error => {
        this.historyLoading = false;
        if (error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403)) {
          this.history = [];
          this.historyHasMore = false;
          this.historyOffset = 0;
        }
        this.historyError = 'Não foi possível carregar o histórico de consultas.';
      }
    });
  }

  trackHistory(_index: number, consultation: ConsultationSummary) { return consultation.id; }

  @HostListener('document:click')
  @HostListener('document:keydown')
  unlockResumedQueueAudio() {
    if (this.patientConsultationActive && !this.room && this.alertAudio?.state !== 'running') {
      void this.enableAlertSound();
    }
  }

  private async enableAlertSound() {
    if (this.physician || this.destroyed) return;
    try {
      const audio = this.alertAudio ??= new AudioContext();
      if (audio.state !== 'running') await audio.resume();
      if (!this.destroyed) this.playCallAlert();
    } catch {
      // The next interaction can unlock audio if the browser blocked playback.
    }
  }

  private playCallAlert() {
    const audio = this.alertAudio;
    const call = this.consultation;
    if (this.physician || this.room || audio?.state !== 'running' || !call ||
        !this.canJoinVideo || this.announcedCallId === call.id) return;
    this.announcedCallId = call.id;
    [523.25, 659.25, 783.99].forEach((frequency, index) => {
      const start = audio.currentTime + index * .16;
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0, start);
      volume.gain.linearRampToValueAtTime(.18, start + .025);
      volume.gain.linearRampToValueAtTime(0, start + .2);
      tone.connect(volume);
      volume.connect(audio.destination);
      tone.onended = () => { tone.disconnect(); volume.disconnect(); };
      tone.start(start);
      tone.stop(start + .2);
    });
  }

  private updatePatientEntryPrompt() {
    if (this.physician || this.destroyed) return;
    const call = this.consultation;
    if (call?.status === 'WAITING' || call?.status === 'CLOSING') this.urgentCareOpen = true;
    const dialog = this.patientEntryDialog.nativeElement;
    if (!call || !this.urgentCareOpen || !this.canJoinVideo || this.room) {
      dialog.close();
      return;
    }
    if (!this.promptedPatientCalls.has(call.id)) {
      dialog.showModal();
      this.promptedPatientCalls.add(call.id);
    }
    this.playCallAlert();
  }

  selectUnit(id: string) {
    if (this.busy || this.room || id === this.unitId || (id && !this.units.some(unit => unit.id === id))) return;
    this.unitId = id;
    this.revision++;
    this.consultation = null;
    this.error = '';
    this.statusError = '';
    this.queueError = '';
    this.updatePatientEntryPrompt();
    void this.refresh();
  }

  async refresh() {
    if (!this.unitId || this.busy || this.refreshing || this.destroyed) return;
    const revision = this.revision;
    const base = this.base;
    const id = this.consultation?.id;
    const terminal = this.consultation?.status === 'CLOSED' || this.consultation?.status === 'CANCELLED';
    this.refreshing = true;
    try {
      const consultationRequest = this.refreshConsultation(revision, base, id, terminal);
      if (this.physician) await Promise.all([consultationRequest, this.refreshWaiting(revision, base)]);
      else await consultationRequest;
    } finally {
      this.refreshing = false;
      if (!this.isCurrent(revision) && !this.busy && !this.destroyed) void this.refresh();
    }
  }

  private async refreshConsultation(revision: number, base: string, id: string | undefined, terminal: boolean) {
    try {
      const path = !this.physician && id && !terminal ? '/' + id : '/active';
      const result = await firstValueFrom(this.portal.request<Consultation | null>('GET', base + path));
      if (!this.isCurrent(revision)) return;
      this.statusError = '';
      if (!this.physician && result?.canJoinVideo && this.consultation?.canJoinVideo === false) this.error = '';
      const expected = this.expectedEncounter;
      this.expectedEncounter = undefined;
      if (expected && result?.encounterId !== expected) {
        void this.router.navigate(['/unidades', this.unitId, 'atendimentos', expected], { replaceUrl: true });
        return;
      }
      if (expected) this.openedEncounter = expected;
      // A terminal consultation can still have a clinical record open after /active returns 204.
      if (result && (!this.clinical || this.consultation?.id === result.id)) this.consultation = result;
      else if (this.physician && this.consultation?.encounterId && !terminal) {
        this.consultation = { ...this.consultation, status: 'CLOSED' };
      } else if (!result && !terminal) this.consultation = null;
      if (this.room && this.consultation?.status !== 'READY') this.disconnect();
      this.updatePatientEntryPrompt();
      if (!terminal && (this.consultation?.status === 'CLOSED' || this.consultation?.status === 'CANCELLED')) {
        this.loadHistory(0);
      }
    } catch (error) {
      if (!this.isCurrent(revision)) return;
      this.statusError = message(error);
      if (error instanceof HttpErrorResponse && (error.status === 403 || error.status === 404)) {
        this.disconnect();
        this.consultation = null;
      }
      this.updatePatientEntryPrompt();
    }
  }

  private async refreshWaiting(revision: number, base: string) {
    try {
      const queue = await firstValueFrom(this.portal.request<{ waiting: number; patients?: WaitingPatient[] }>('GET', base + '/queue'));
      if (!this.isCurrent(revision)) return;
      if (!Array.isArray(queue.patients)) {
        throw new Error('A API não disponibilizou a lista de pacientes. Confira se o backend está atualizado.');
      }
      this.waiting = queue.waiting;
      this.waitingPatients = queue.patients;
      if (!this.selectedPatient && this.selectedPatientId) {
        this.selectedPatientId = undefined;
        if (!this.error) this.connectionNote = 'A paciente selecionada saiu da fila. Selecione outra paciente.';
      }
      this.checkedQueue = true;
      this.queueError = '';
    } catch (error) {
      if (!this.isCurrent(revision)) return;
      this.checkedQueue = false;
      this.queueError = message(error);
    }
  }

  async action(action: 'queue' | 'claim' | 'start' | 'cancel' | 'close') {
    if (this.busy || !this.unitId) return;
    const selected = this.selectedPatient;
    if (action === 'claim' && (!selected || !this.checkedQueue || this.statusError || !await this.canLeave())) return;
    if (action === 'claim' && this.selectedPatientId !== selected?.id) return;
    if (action === 'close' && this.consultation?.status === 'READY' && !await this.confirmation.ask(
      'Encerrar videochamada?', 'A sala será encerrada para as duas pessoas. O registro clínico continuará aberto.',
      'Encerrar sala', 'Continuar na sala'
    )) return;
    if (this.busy || this.destroyed) return;
    const id = action === 'claim' ? selected?.id : this.consultation?.id;
    const direct = action === 'queue';
    if (!direct && !id) return;
    if (direct) void this.enableAlertSound();
    this.revision++;
    this.busy = true;
    this.error = '';
    let openingRoom = action === 'start';
    let connectAfterAction = false;
    if (action === 'claim' || openingRoom) this.connectionNote = 'Preparando a sala de vídeo…';
    try {
      const result = await firstValueFrom(this.portal.request<Consultation | null>('POST',
        this.base + (direct ? '/' + action : '/' + encodeURIComponent(id!) + '/' + action)));
      if (this.destroyed) return;
      if (result || action !== 'claim') this.consultation = result;
      this.updatePatientEntryPrompt();
      if (action === 'claim') this.selectedPatientId = undefined;
      if (action === 'claim' && result?.status === 'PREPARING') {
        openingRoom = true;
        const ready = await firstValueFrom(this.portal.request<Consultation>('POST',
          this.base + '/' + encodeURIComponent(result.id) + '/start'));
        if (this.destroyed) return;
        this.consultation = ready;
      }
      this.connectionNote = '';
      if (action === 'close' || action === 'cancel') this.disconnect();
      if (action === 'close' || (!this.physician && action === 'cancel')) this.loadHistory(0);
      if (action === 'claim' && !result) this.connectionNote = 'Nenhuma paciente disponível na fila.';
      connectAfterAction = this.physician && (action === 'claim' || action === 'start') &&
        !!result && this.consultation?.status === 'READY';
    } catch (error) {
      if (!this.destroyed) {
        this.connectionNote = '';
        if (action === 'claim' && !openingRoom && error instanceof HttpErrorResponse && error.status === 409) {
          this.selectedPatientId = undefined;
          this.error = 'A paciente selecionada não está mais disponível ou já existe uma consulta ativa. Confira a fila atualizada.';
        } else this.error = openingRoom && error instanceof HttpErrorResponse && error.status === 503
          ? 'O serviço de vídeo está indisponível. A paciente continua reservada. Tente abrir a sala novamente.'
          : message(error);
      }
    } finally {
      this.busy = false;
      if (connectAfterAction) await this.connect();
      else void this.refresh();
    }
  }

  async connect() {
    if (this.busy || this.room || this.consultation?.status !== 'READY' || (!this.physician && !this.patientCanAttemptJoin)) return;
    if (!this.physician) this.patientEntryDialog.nativeElement.close();
    this.revision++;
    this.busy = true;
    this.error = '';
    const consultationId = this.consultation.id;
    this.connectionNote = 'Verificando disponibilidade da sala…';
    try {
      const access = await firstValueFrom(this.portal.request<VideoAccess>('POST',
        this.base + '/' + consultationId + '/video-token'));
      if (this.destroyed) return;
      this.connectionNote = this.camera || this.microphone ? 'Aguardando acesso aos dispositivos selecionados…' : 'Conectando à sala…';
      const video = await this.loadVideo();
      if (this.destroyed) return;
      const tracks = this.camera || this.microphone
        ? await video.createLocalTracks({ audio: this.microphone, video: this.camera ? { width: 640 } : false, logLevel: 'off' })
        : [];
      if (this.destroyed) {
        tracks.forEach(track => { if (track.kind !== 'data') track.stop(); });
        return;
      }
      this.tracks = tracks;
      this.connectionNote = 'Conectando à sala…';
      this.pendingConnection = video.connect(access.token, { name: access.roomSid, tracks, logLevel: 'off' });
      const room = await this.pendingConnection;
      this.pendingConnection = undefined;
      if (this.destroyed) {
        room.disconnect();
        return;
      }
      this.room = room;
      if (this.physician) this.openedEncounter = this.consultation.encounterId || undefined;
      tracks.forEach(track => this.previewLocal(track));
      room.participants.forEach(participant => this.attachParticipant(participant));
      room.on('participantConnected', participant => this.attachParticipant(participant));
      room.on('participantDisconnected', participant => {
        this.participantCleanup.get(participant)?.();
        this.participantCleanup.delete(participant);
        this.peerConnected = this.participantCleanup.size > 0;
      });
      room.on('reconnecting', () => this.connectionNote = 'Reconectando à sala…');
      room.on('reconnected', () => this.connectionNote = '');
      room.on('disconnected', () => {
        if (this.room !== room) return;
        room.removeAllListeners();
        this.room = undefined;
        this.disconnect();
        if (!this.destroyed) this.error = 'A conexão de vídeo foi interrompida. Confira se a sala continua disponível.';
        void this.refresh();
      });
      this.connectionNote = '';
    } catch (error) {
      this.pendingConnection = undefined;
      this.disconnect();
      if (!this.destroyed) {
        if (!this.physician && error instanceof HttpErrorResponse && error.status === 409) {
          this.error = 'O médico ainda não está conectado. Aguarde a liberação da entrada.';
          if (this.consultation) this.consultation = { ...this.consultation, canJoinVideo: false };
        } else this.error = error instanceof HttpErrorResponse ? message(error)
          : 'Não foi possível entrar na sala. Confira a conexão e o acesso à câmera e ao microfone.';
      }
    } finally {
      this.busy = false;
      void this.refresh();
    }
  }

  private attachParticipant(participant: RemoteParticipant) {
    if (this.participantCleanup.has(participant)) return;
    this.peerConnected = true;
    const attached = new Map<RemoteTrack, () => void>();
    const attach = (track: RemoteTrack) => {
      if (track.kind === 'data' || attached.has(track)) return;
      const element = track.attach();
      element.setAttribute('playsinline', '');
      this.remoteMedia.nativeElement.appendChild(element);
      void this.play(element);
      const updateVideo = () => {
        if (track.kind !== 'video') return;
        if (track.isEnabled) this.remoteVideo.add(track);
        else this.remoteVideo.delete(track);
        this.peerVideo = this.remoteVideo.size > 0;
      };
      updateVideo();
      track.on('enabled', updateVideo);
      track.on('disabled', updateVideo);
      attached.set(track, () => {
        track.removeListener('enabled', updateVideo);
        track.removeListener('disabled', updateVideo);
        this.remoteVideo.delete(track);
        this.peerVideo = this.remoteVideo.size > 0;
        track.detach(element);
        element.remove();
      });
    };
    const detach = (track: RemoteTrack) => {
      attached.get(track)?.();
      attached.delete(track);
    };
    participant.tracks.forEach(publication => { if (publication.track) attach(publication.track); });
    participant.on('trackSubscribed', attach);
    participant.on('trackUnsubscribed', detach);
    this.participantCleanup.set(participant, () => {
      participant.removeListener('trackSubscribed', attach);
      participant.removeListener('trackUnsubscribed', detach);
      attached.forEach(cleanup => cleanup());
      attached.clear();
    });
  }

  private async play(element: HTMLMediaElement) {
    try { await element.play(); }
    catch { if (!this.destroyed && this.room && element.isConnected) this.playbackBlocked = true; }
  }
  resumePlayback() {
    this.playbackBlocked = false;
    this.remoteMedia.nativeElement.querySelectorAll<HTMLMediaElement>('audio, video').forEach(element => void this.play(element));
  }

  private previewLocal(track: LocalTrack) {
    if (track.kind !== 'video') return;
    const element = track.attach();
    element.muted = true;
    element.setAttribute('playsinline', '');
    this.localMedia.nativeElement.appendChild(element);
  }

  async toggleMedia(kind: 'audio' | 'video') {
    if (this.busy || this.changingMedia) return;
    const control = kind === 'audio' ? 'microphone' : 'camera';
    const room = this.room;
    if (!room) {
      this[control] = !this[control];
      return;
    }

    const current = this.tracks.find(track => track.kind === kind);
    if (current && current.kind !== 'data') {
      current.stop();
      room.localParticipant.unpublishTrack(current);
      current.detach().forEach(element => element.remove());
      this.tracks = this.tracks.filter(track => track !== current);
      this[control] = false;
      return;
    }

    this.changingMedia = true;
    this.error = '';
    try {
      const video = await this.loadVideo();
      if (this.room !== room) return;
      const tracks = await video.createLocalTracks({
        audio: kind === 'audio', video: kind === 'video' ? { width: 640 } : false, logLevel: 'off'
      });
      for (const track of tracks) {
        if (track.kind === 'data') continue;
        if (this.room !== room) { track.stop(); continue; }
        this.tracks.push(track);
        try {
          await room.localParticipant.publishTrack(track);
        } catch (error) {
          track.stop();
          this.tracks = this.tracks.filter(item => item !== track);
          throw error;
        }
        if (this.room === room) {
          this.previewLocal(track);
          this[control] = true;
        }
      }
    } catch {
      if (this.room === room) this.error = `Não foi possível ativar ${kind === 'audio' ? 'o microfone' : 'a câmera'}. Confira a permissão no navegador.`;
    } finally {
      this.changingMedia = false;
    }
  }

  disconnect() {
    this.pendingConnection?.cancel();
    this.pendingConnection = undefined;
    const room = this.room;
    this.room = undefined;
    room?.removeAllListeners();
    this.participantCleanup.forEach(cleanup => cleanup());
    this.participantCleanup.clear();
    room?.disconnect();
    for (const track of this.tracks) {
      if (track.kind !== 'data') { track.stop(); track.detach().forEach(element => element.remove()); }
    }
    this.tracks = [];
    this.localMedia?.nativeElement.replaceChildren();
    this.remoteMedia?.nativeElement.replaceChildren();
    this.peerConnected = false;
    this.peerVideo = false;
    this.playbackBlocked = false;
    this.connectionNote = '';
  }

  private isCurrent(revision: number) { return !this.destroyed && revision === this.revision; }
}
