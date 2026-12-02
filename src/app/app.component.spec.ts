import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { NgZone } from '@angular/core';
import { By } from '@angular/platform-browser';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, RouteReuseStrategy } from '@angular/router';
import { AppComponent } from './app.component';
import { PortalRouteReuse, routes } from './app.routes';
import { Portal } from './core/session';
import { EncounterComponent } from './features/encounters/encounter';
import { Assessment, Details, Draft } from './core/models';
import { firstValueFrom, map, mergeMap, throwError } from 'rxjs';

describe('AppComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter(routes), { provide: RouteReuseStrategy, useClass: PortalRouteReuse }]
    }).compileComponents();
  });

  it('loads portal configuration and exposes a keyboard skip link', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('assets/portal-config.json').flush({ apiBase: '/api/v1', oidc: null, demo: true });
    http.verify();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('a.skip')?.textContent).toContain('Pular para o conteúdo');
    expect(page.querySelector('main')?.id).toBe('main');
  });

  it('toggles between dark and light and persists the choice', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('assets/portal-config.json').flush({ apiBase: '/api/v1', oidc: null, demo: true });
    const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.theme-toggle')!;
    try {
      button.click();
      fixture.detectChanges();
      const first = document.documentElement.dataset['theme'];
      expect(first === 'light' || first === 'dark').toBeTrue();
      expect(button.getAttribute('aria-pressed')).toBe(String(first === 'dark'));
      expect(document.cookie).toContain('gestacolhe_theme=' + first);
      button.click();
      fixture.detectChanges();
      const second = first === 'dark' ? 'light' : 'dark';
      expect(document.documentElement.dataset['theme']).toBe(second);
      expect(button.getAttribute('aria-pressed')).toBe(String(second === 'dark'));
      expect(document.cookie).toContain('gestacolhe_theme=' + second);
    } finally {
      document.cookie = 'gestacolhe_theme=; Path=/; Max-Age=0; SameSite=Lax';
      delete document.documentElement.dataset['theme'];
    }
  });

  it('opens the telecare queue by default for a physician in an enabled unit', async () => {
    const portal = TestBed.inject(Portal);
    const navigate = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    const unit = { id: 'unit', name: 'Unidade sintética', role: 'CLINICIAN' as const, canProvideTelecare: true };
    await portal.selectUnit(unit);
    expect(navigate).toHaveBeenCalledWith('/teleatendimento/medico');
    portal.rememberDestination('/fila');
    await portal.selectUnit(unit);
    expect(navigate.calls.mostRecent().args).toEqual(['/fila']);
    await portal.selectUnit({ ...unit, canProvideTelecare: false });
    expect(navigate.calls.mostRecent().args).toEqual(['/fila']);
  });

  async function start(role: 'ADMIN' | 'CLINICIAN') {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('assets/portal-config.json').flush({ apiBase: '/api/v1', oidc: null, demo: true });
    const portal = TestBed.inject(Portal);
    const router = TestBed.inject(Router);
    const zone = TestBed.inject(NgZone);
    await zone.run(() => router.navigateByUrl('/'));
    await zone.run(() => portal.startDemo(role));
    await zone.run(() => portal.selectUnit(portal.session!.units[0]));
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    async function until(condition: () => boolean) {
      for (let attempt = 0; attempt < 100; attempt++) {
        fixture.detectChanges();
        if (condition()) return;
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      throw new Error('Estado esperado ausente: ' + page.innerText);
    }
    const buttons = (label: string) => Array.from(page.querySelectorAll('button')).filter(
      button => !button.closest('[hidden], dialog:not([open])') && button.textContent?.replace(/\s+/g, ' ').trim() === label
    );
    async function click(label: string) {
      await until(() => buttons(label).some(button => !button.disabled));
      buttons(label).find(button => !button.disabled)!.click();
    }
    async function fill(name: string, value: string) {
      const selector = `#${name}, [formControlName="${name}"]`;
      await until(() => !!page.querySelector(selector));
      const field = page.querySelector<HTMLInputElement>(selector)!;
      field.value = value;
      field.dispatchEvent(new Event('input'));
    }
    const see = (text: string) => until(() => page.innerText.includes(text));
    return { click, fill, page, portal, router, zone, see, fixture, until };
  }

  it('retries an unconfirmed triage with the original key and approves the saved SBAR', async () => {
    const { click, fill, page, portal, see } = await start('CLINICIAN');
    await click('Ver e assumir');
    await click('Assumir atendimento');
    await see('Queixa principal');
    await fill('complaint', 'Queixa sintética');
    await fill('temperature', '37,5');
    const send = portal.records.bind(portal);
    const attempts: { body: unknown; key?: string }[] = [];
    let competingSave = true;
    spyOn(portal, 'records').and.callFake((method, path, body, key) => {
      if (method === 'POST' && path.endsWith('/triages')) {
        attempts.push({ body, key });
        if (attempts.length === 1) return send(method, path, body, key).pipe(
          mergeMap(() => throwError(() => new HttpErrorResponse({ status: 0 })))
        );
      }
      if (method === 'PUT' && path.endsWith('/sbar') && competingSave) {
        competingSave = false;
        return send(method, path, { version: 0, content: {
          situation: 'Versão de outra sessão', background: 'Histórico sintético',
          assessment: 'Avaliação sintética', recommendation: 'Revisão sintética'
        } }, key).pipe(mergeMap(() => throwError(() => new HttpErrorResponse({ status: 409 }))));
      }
      return send(method, path, body, key);
    });
    await click('Registrar triagem');
    await see('Não foi possível confirmar o registro.');
    await click('Confirmar registro');
    await see('Classificação inconclusiva');
    expect(attempts.length).toBe(2);
    expect(attempts[0].key).toBeTruthy();
    expect(attempts[1]).toEqual(attempts[0]);
    expect(attempts[0].body).toEqual(jasmine.objectContaining({ clinicalData: jasmine.objectContaining({ temperatura: 37.5 }) }));
    await click('SBAR');
    await click('Gerar rascunho com IA');
    await see('IA indisponível. Resultado clínico disponível.');
    await fill('situation', 'Edição local sintética');
    await click('Salvar rascunho');
    await see('Outra sessão alterou o SBAR.');
    await see('Edição local sintética');
    page.querySelector<HTMLInputElement>('app-sbar input[type="checkbox"]')!.click();
    await click('Reaplicar edição local');
    await click('Salvar rascunho');
    await see('Rascunho salvo.');
    const confirmation = page.querySelector<HTMLInputElement>('app-sbar input[type="checkbox"]')!;
    confirmation.click();
    await click('Aprovar SBAR');
    await see('SBAR aprovado.');
    await click('Trocar unidade');
    await click('Unidade Jardim das FloresEquipe assistencial');
    await see('Nenhum atendimento em espera');
    expect(page.innerText).not.toContain('Mariana Costa');
  }, 10000);

  it('lets administration add a professional, activate the membership, and open an encounter', async () => {
    const { click, fill, page, see } = await start('ADMIN');
    page.querySelector<HTMLAnchorElement>('a[routerLink="/equipe"]')!.click();
    await click('Cadastrar profissional');
    await fill('displayName', 'Profissional de teste');
    await fill('identitySubject', 'teste-sintetico');
    await fill('council', 'COREN');
    await fill('registration', '12345');
    await fill('registrationRegion', 'CE');
    await click('Salvar profissional');
    await see('Vínculo de Profissional de teste');
    page.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
    await see('Conferi o registro no conselho profissional.');
    page.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1].click();
    await click('Salvar vínculo');
    await see('Vínculo ativo.');
    page.querySelector<HTMLAnchorElement>('a[routerLink="/fila"]')!.click();
    await click('Abrir atendimento');
    await click('Selecionar');
    await click('Editar cadastro');
    await fill('fullName', 'Paciente sintética atualizada');
    await click('Salvar cadastro');
    await see('Cadastro atualizado.');
    await see('Paciente sintética atualizada');
    await click('Abrir atendimento');
    await click('Confirmar abertura');
    await see('Atendimento aberto e adicionado à fila.');
    expect(TestBed.inject(Router).url).toBe('/fila');
  }, 10000);

  it('keeps the SBAR open across refresh and protects local text when leaving or switching assessments', async () => {
    const { click, fill, page, portal, router, zone, see, fixture, until } = await start('CLINICIAN');
    await click('Ver e assumir');
    await click('Assumir atendimento');
    await fill('complaint', 'Registro sintético para testar a retomada');
    await click('Registrar triagem');
    await see('Triagem registrada');
    const encounter = fixture.debugElement.query(By.directive(EncounterComponent)).componentInstance as EncounterComponent;
    const opened = encounter.active!;
    await click('SBAR');
    await fill('situation', 'Rascunho preservado');
    const before = encounter.sbar!.draft!.version;
    const added: Assessment = { ...opened, id: crypto.randomUUID() };
    const send = portal.records.bind(portal);
    spyOn(portal, 'records').and.callFake(<T>(method: string, path: string, body?: unknown, key?: string) => {
      if (method === 'GET' && path.startsWith(encounter.path + '?')) {
        return send<T>(method, path, body, key).pipe(map(value => {
          const details = value as Details;
          return { ...details, encounter: { ...details.encounter, version: details.encounter.version + 1 }, triages: [added] } as T;
        }));
      }
      return send<T>(method, path, body, key);
    });
    await until(() => encounter.loaded);
    encounter.load(20, true);
    await see('Há novidades neste atendimento');
    expect(encounter.active?.id).toBe(opened.id);
    expect(encounter.sbar?.draft?.version).toBe(before);
    expect(encounter.sbar?.form.controls.situation.value).toBe('Rascunho preservado');

    const change = encounter.chooseAssessment(added);
    await click('Continuar editando');
    await change;
    expect(encounter.active?.id).toBe(opened.id);
    await click('Trocar unidade');
    await click('Continuar editando');
    expect(portal.unit).toBeTruthy();

    const direct = router.url;
    const leaving = zone.run(() => router.navigateByUrl('/fila'));
    await click('Descartar alterações');
    expect(await leaving).toBeTrue();
    expect(await zone.run(() => router.navigateByUrl(direct))).toBeTrue();
    await see('Visão geral');
    const reopened = fixture.debugElement.query(By.directive(EncounterComponent)).componentInstance as EncounterComponent;
    expect(reopened).not.toBe(encounter);
    expect(reopened.sbar).toBeUndefined();
  }, 10000);


  it('shows the approved server version and keeps local SBAR text available after a concurrent approval', async () => {
    const { click, fill, page, portal, see, fixture } = await start('CLINICIAN');
    await click('Ver e assumir');
    await click('Assumir atendimento');
    await fill('complaint', 'Avaliação sintética para aprovação concorrente');
    await click('Registrar triagem');
    await see('Triagem registrada');
    const encounter = fixture.debugElement.query(By.directive(EncounterComponent)).componentInstance as EncounterComponent;
    await click('SBAR');
    await fill('situation', 'Texto local ainda não salvo');
    const path = encounter.draftPath;
    const version = encounter.sbar!.draft!.version;
    await firstValueFrom(portal.records<Draft>('POST', path + '/approve', { version }));
    encounter.sbar!.checkForUpdates();
    await click('Conferir versão do SBAR');
    await see('Texto local ainda não salvo');
    await see('Versão do servidor');
    expect(encounter.sbar?.draft?.approvedAt).toBeTruthy();
    expect(page.querySelector('app-sbar textarea')).toBeNull();
    await click('Descartar edição local');
    expect(encounter.sbar?.local).toBeUndefined();
  }, 10000);

});
