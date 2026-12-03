import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Router } from '@angular/router';
import { catchError, defer, finalize, firstValueFrom, map, Observable, of, shareReplay, switchMap, tap, throwError } from 'rxjs';
import { Encounter, Session, Status, Unit } from './models';
import { encounterDestination, internalDestination } from './destination';
import { DemoApi } from './demo';

interface Oidc { clientId: string; authorizationEndpoint: string; tokenEndpoint: string; endSessionEndpoint?: string; scope?: string }
interface Config { apiBase: string; oidc: Oidc | null; demo: boolean }
interface TokenResponse { access_token: string; id_token?: string; refresh_token?: string; expires_in?: number }
interface LoginTransaction { state: string; verifier: string; startedAt: number; destination?: string }
const patientSwitchKey = 'gestacolhe.oidc.switch-patient';
const transactionKey = 'gestacolhe.oidc.transaction';
const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

// The ID token supplies a display label. Patient access is decided by the API.
function accountLabel(idToken: string): string {
  try {
    const payload = idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(payload), char => char.charCodeAt(0));
    const claims: { preferred_username?: unknown; email?: unknown } = JSON.parse(new TextDecoder().decode(bytes));
    const label = claims.preferred_username || claims.email;
    return typeof label === 'string' ? label : '';
  } catch { return ''; }
}

@Injectable({ providedIn: 'root' })
export class Portal {
  config: Config | null = null;
  session: Session | null = null;
  patientAccountUnlinked = false;
  unlinkedAccountLabel = '';
  patientUnits: { id: string; name: string }[] | null = null;
  unit: Unit | null = null;
  queueFilter = { status: 'WAITING' as Status, offset: 0 };
  private destination?: string;
  error = '';
  notice = '';
  expired = false;
  busy = false;
  changingUnit = false;
  private token = '';
  private idToken = '';
  private refreshToken = '';
  private expiresAt = 0;
  private refreshBefore = 0;
  private refreshRequest?: Observable<string>;
  private sessionVersion = 0;
  private demo: DemoApi | null = null;

  constructor(private http: HttpClient, private router: Router) {}
  get clinician() { return this.unit?.role === 'CLINICIAN'; }
  get admin() { return this.unit?.role === 'ADMIN'; }
  get patientDestination() { return this.destination === '/teleatendimento/paciente'; }
  get demoActive() { return !!this.demo; }
  get unitPath() { return '/units/' + encodeURIComponent(this.unit!.id); }
  private get redirectUri() { return new URL(document.baseURI).href; }

  async initialize() {
    this.busy = true;
    try {
      this.config = await firstValueFrom(this.http.get<Config>('assets/portal-config.json'));
      const locationUrl = new URL(location.href);
      if (!locationUrl.searchParams.has('code') && !locationUrl.searchParams.has('error')) {
        if (locationUrl.href === this.redirectUri && sessionStorage.getItem(patientSwitchKey) === '1') {
          sessionStorage.removeItem(patientSwitchKey);
          await this.login(true);
        }
        return;
      }
      history.replaceState(null, '', this.redirectUri);
      const raw = sessionStorage.getItem(transactionKey);
      sessionStorage.removeItem(transactionKey);
      const oidc = this.config.oidc;
      const transaction: LoginTransaction | null = raw ? JSON.parse(raw) : null;
      if (!oidc || !transaction || locationUrl.searchParams.get('error') ||
          Date.now() - transaction.startedAt > 600_000 || transaction.state !== locationUrl.searchParams.get('state')) {
        throw new Error('Não foi possível concluir o acesso institucional.');
      }
      const body = new URLSearchParams({
        grant_type: 'authorization_code', client_id: oidc.clientId, code: locationUrl.searchParams.get('code')!,
        redirect_uri: this.redirectUri, code_verifier: transaction.verifier
      });
      const response = await firstValueFrom(this.exchangeToken(oidc, body));
      this.acceptTokens(response);
      this.expired = false;
      this.destination = internalDestination(transaction.destination);
      if (this.destination === '/teleatendimento/paciente') {
        const units = await firstValueFrom(this.request<{ id: string; name: string }[]>('GET', '/telecare/patient/units'));
        if (!Array.isArray(units)) throw new Error('Não foi possível consultar as unidades vinculadas à sua conta.');
        if (!units.length) {
          this.patientAccountUnlinked = true;
          this.unlinkedAccountLabel = accountLabel(this.idToken);
          this.error = 'A conta usada não tem vínculo de paciente. Troque para a conta vinculada ao cadastro ou solicite o vínculo à unidade.';
          this.clearTokens();
          return;
        }
        this.patientUnits = units;
        this.destination = undefined;
        await this.router.navigateByUrl('/teleatendimento/paciente');
      } else {
        await this.loadSession();
      }
    } catch (error) {
      this.clearTokens();
      this.idToken = '';
      this.patientUnits = null;
      this.error = error instanceof HttpErrorResponse && error.status === 403
        ? 'Solicite à administração da unidade a ativação do seu vínculo institucional.'
        : message(error);
    } finally { this.busy = false; }
  }

  async login(patient = false) {
    if (patient && this.patientAccountUnlinked && this.config?.oidc?.endSessionEndpoint) {
      sessionStorage.setItem(patientSwitchKey, '1');
      this.logout();
      return;
    }
    if (patient) this.rememberDestination('/teleatendimento/paciente');
    else if (this.patientDestination) this.destination = undefined;
    const oidc = this.config?.oidc;
    if (!oidc) { this.error = 'O acesso institucional ainda precisa ser configurado.'; return; }
    try {
      const state = base64url(crypto.getRandomValues(new Uint8Array(32)));
      const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)));
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
      sessionStorage.setItem(transactionKey, JSON.stringify({ state, verifier, startedAt: Date.now(), destination: this.destination }));
      const url = new URL(oidc.authorizationEndpoint);
      Object.entries({ client_id: oidc.clientId, redirect_uri: this.redirectUri, response_type: 'code',
        scope: oidc.scope || 'openid profile', state, code_challenge_method: 'S256', code_challenge: base64url(new Uint8Array(hash))
      }).forEach(([key, value]) => url.searchParams.set(key, value));
      if (patient) url.searchParams.set('prompt', 'login');
      location.assign(url.href);
    } catch { this.error = 'Não foi possível iniciar a autenticação. Use uma conexão segura.'; }
  }

  async startDemo(role: RoleChoice) {
    if (!this.config?.demo || this.busy) return;
    this.demo = new DemoApi(role);
    this.expired = false;
    await this.loadSession();
  }

  private async loadSession() {
    this.session = await firstValueFrom(this.request<Session>('GET', '/me'));
    this.error = '';
    const target = this.destination && encounterDestination(this.destination);
    if (target) {
      const unit = this.session.units.find(item => item.id === target.unitId);
      if (unit?.role === 'CLINICIAN') { await this.selectUnit(unit); return; }
      this.destination = undefined;
      this.notice = 'Seu perfil não tem acesso a este atendimento.';
    }
    if (this.session.units.length === 1) await this.selectUnit(this.session.units[0]);
  }

  rememberDestination(url: string) {
    const target = internalDestination(url);
    if (target) this.destination = target;
  }

  async selectUnit(unit: Unit) {
    const destination = this.destination;
    const target = destination && encounterDestination(destination);
    const accessible = target ? target.unitId === unit.id && unit.role === 'CLINICIAN'
      : destination === '/teleatendimento/medico' ? !!unit.canProvideTelecare
      : destination !== '/equipe' || unit.role === 'ADMIN';
    if (this.unit?.id !== unit.id) this.queueFilter = { status: 'WAITING', offset: 0 };
    this.destination = undefined;
    this.unit = unit;
    const landingPage = unit.canProvideTelecare && !this.demoActive ? '/teleatendimento/medico' : '/fila';
    await this.router.navigateByUrl(accessible && destination ? destination : landingPage);
  }

  async changeUnit() {
    if (this.changingUnit) return;
    this.changingUnit = true;
    try {
      if (await this.router.navigateByUrl('/')) this.clearContext();
    } finally { this.changingUnit = false; }
  }

  logout(expired = false) {
    const endpoint = !expired && !this.demo && this.config?.oidc?.endSessionEndpoint;
    const idToken = this.idToken;
    if (expired) this.rememberDestination(this.router.url);
    else this.destination = undefined;
    this.clearContext();
    this.session = null;
    this.patientUnits = null;
    this.patientAccountUnlinked = false;
    this.unlinkedAccountLabel = '';
    this.demo = null;
    this.clearTokens();
    this.idToken = '';
    this.error = '';
    this.expired = expired;
    sessionStorage.removeItem(transactionKey);
    void this.router.navigateByUrl('/');
    if (endpoint) {
      const url = new URL(endpoint);
      url.searchParams.set('client_id', this.config!.oidc!.clientId);
      if (idToken) url.searchParams.set('id_token_hint', idToken);
      url.searchParams.set('post_logout_redirect_uri', this.redirectUri);
      location.assign(url.href);
    }
  }

  private clearContext() {
    this.unit = null;
    this.queueFilter = { status: 'WAITING', offset: 0 };
    this.notice = '';
  }

  request<T>(method: string, path: string, body?: unknown, key?: string): Observable<T> {
    if (this.demo) return this.demo.request<T>(method, path, body, key);
    return this.apiRequest(path, (url, headers) => this.http.request<T>(method, url, { body, headers }), key);
  }

  download(path: string): Observable<Blob> {
    return this.apiRequest(path, (url, headers) => this.http.get(url, { headers, responseType: 'blob' }));
  }

  private apiRequest<T>(path: string, request: (url: string, headers: HttpHeaders) => Observable<T>, key?: string): Observable<T> {
    const base = new URL(this.config!.apiBase, document.baseURI);
    const url = new URL(base.href.replace(/\/$/, '') + path);
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname.replace(/\/$/, '') + '/')) {
      return throwError(() => new Error('Destino da API inválido.'));
    }
    return defer(() => {
      const version = this.sessionVersion;
      const send = (token: string) => {
        let headers = new HttpHeaders();
        if (token) headers = headers.set('Authorization', 'Bearer ' + token);
        if (key) headers = headers.set('Idempotency-Key', key);
        return request(url.href, headers);
      };
      const access = this.refreshToken && this.expiresAt && Date.now() >= this.refreshBefore
        ? this.refreshAccess(version) : of(this.token);
      return access.pipe(switchMap(token => send(token).pipe(catchError(error => {
        if (!(error instanceof HttpErrorResponse) || error.status !== 401 || !token || version !== this.sessionVersion) {
          return throwError(() => error);
        }
        const renewed = token === this.token ? this.refreshAccess(version) : of(this.token);
        return renewed.pipe(switchMap(freshToken => send(freshToken).pipe(tap({
          error: retryError => {
            if (retryError.status === 401 && version === this.sessionVersion && freshToken === this.token) this.logout(true);
          }
        }))));
      }))));
    });
  }

  private exchangeToken(oidc: Oidc, body: URLSearchParams) {
    return this.http.post<TokenResponse>(oidc.tokenEndpoint, body.toString(), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    });
  }

  private acceptTokens(response: TokenResponse) {
    if (!response.access_token) throw new Error('O provedor retornou uma sessão inválida.');
    this.token = response.access_token;
    this.idToken = response.id_token || this.idToken;
    this.refreshToken = response.refresh_token || this.refreshToken;
    const seconds = response.expires_in;
    this.expiresAt = typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0
      ? Date.now() + seconds * 1000 : 0;
    this.refreshBefore = this.expiresAt ? this.expiresAt - Math.min(30000, seconds! * 100) : 0;
  }

  private refreshAccess(version: number): Observable<string> {
    if (this.refreshRequest) return this.refreshRequest;
    const oidc = this.config?.oidc;
    const refreshToken = this.refreshToken;
    if (!oidc || !refreshToken) {
      this.logout(true);
      return throwError(() => new HttpErrorResponse({ status: 401 }));
    }

    const body = new URLSearchParams({
      grant_type: 'refresh_token', client_id: oidc.clientId, refresh_token: refreshToken
    });
    this.refreshRequest = this.exchangeToken(oidc, body).pipe(
      map(response => {
        if (version !== this.sessionVersion) throw new Error('A sessão foi encerrada.');
        this.acceptTokens(response);
        return this.token;
      }),
      catchError(error => {
        if (version === this.sessionVersion && error instanceof HttpErrorResponse &&
            (error.status === 401 || error.error?.error === 'invalid_grant')) this.logout(true);
        return throwError(() => error);
      }),
      finalize(() => { if (version === this.sessionVersion) this.refreshRequest = undefined; }),
      shareReplay({ bufferSize: 1, refCount: false })
    );
    return this.refreshRequest;
  }

  private clearTokens() {
    this.sessionVersion++;
    this.token = '';
    this.refreshToken = '';
    this.expiresAt = 0;
    this.refreshBefore = 0;
    this.refreshRequest = undefined;
  }

  records<T>(method: string, path: string, body?: unknown, key?: string) {
    const unit = this.unit;
    if (!unit) return throwError(() => new Error('Selecione uma unidade.'));
    return this.request<T>(method, this.unitPath + path, body, key);
  }

  openDetails(encounter: Encounter) {
    void this.router.navigate(['/unidades', this.unit!.id, 'atendimentos', encounter.id]);
  }
}
type RoleChoice = 'ADMIN' | 'CLINICIAN';

export function message(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) return error instanceof Error ? error.message : 'Não foi possível concluir a ação.';
  const fallback: Record<number, string> = {
    0: 'Conexão indisponível. Tente novamente.', 400: 'Confira os dados preenchidos.',
    401: 'A sessão expirou. Entre novamente.', 403: 'Seu perfil não tem permissão para esta ação. Volte à fila.',
    404: 'Registro não encontrado.', 409: 'O registro foi alterado. Confira o estado atualizado.'
  };
  const text = error.status === 400 && typeof error.error?.mensagem === 'string' ? error.error.mensagem : fallback[error.status];
  const requestId = error.headers.get('X-Request-Id') || error.error?.requestId;
  return (text || 'Não foi possível concluir a ação.') + (requestId ? ' Identificador da solicitação: ' + requestId : '');
}
