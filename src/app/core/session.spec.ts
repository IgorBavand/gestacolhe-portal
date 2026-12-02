import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Portal } from './session';

describe('Renovação OIDC', () => {
  const api = 'http://localhost:8080/api/v1';
  const endpoint = 'http://localhost:8180/token';
  let portal: Portal;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    });
    portal = TestBed.inject(Portal);
    http = TestBed.inject(HttpTestingController);
    portal.config = { apiBase: api, demo: false, oidc: {
      clientId: 'portal', tokenEndpoint: endpoint, authorizationEndpoint: 'http://localhost:8180/auth'
    } };
    portal['acceptTokens']({ access_token: 'original', refresh_token: 'refresh-one', expires_in: 300 });
  });

  afterEach(() => http.verify());

  it('shares one refresh after concurrent 401s and retries with the same body and idempotency key', () => {
    const body = { decision: 'test' };
    portal.request('POST', '/record', body, 'one-attempt').subscribe();
    portal.request('GET', '/active').subscribe();
    http.expectOne(api + '/record').flush(null, { status: 401, statusText: 'Unauthorized' });
    http.expectOne(api + '/active').flush(null, { status: 401, statusText: 'Unauthorized' });

    const refresh = http.expectOne(endpoint);
    expect(new URLSearchParams(refresh.request.body).get('refresh_token')).toBe('refresh-one');
    refresh.flush({ access_token: 'renewed', refresh_token: 'refresh-two', expires_in: 300 });

    const write = http.expectOne(api + '/record');
    expect(write.request.headers.get('Authorization')).toBe('Bearer renewed');
    expect(write.request.headers.get('Idempotency-Key')).toBe('one-attempt');
    expect(write.request.body).toBe(body);
    write.flush({});
    const read = http.expectOne(api + '/active');
    expect(read.request.headers.get('Authorization')).toBe('Bearer renewed');
    read.flush({});

    portal.request('GET', '/active').subscribe();
    http.expectOne(api + '/active').flush(null, { status: 401, statusText: 'Unauthorized' });
    const next = http.expectOne(endpoint);
    expect(new URLSearchParams(next.request.body).get('refresh_token')).toBe('refresh-two');
    next.flush({ access_token: 'renewed-again' });
    http.expectOne(api + '/active').flush({});
  });

  it('renews an expiring access token before the API request and keeps the session on network failure', () => {
    portal['refreshBefore'] = Date.now() - 1;
    const failure = jasmine.createSpy('failure');
    portal.request('GET', '/patient/active').subscribe({ error: failure });
    http.expectNone(api + '/patient/active');
    http.expectOne(endpoint).error(new ProgressEvent('offline'));
    expect(failure).toHaveBeenCalled();
    expect(portal.expired).toBeFalse();

    portal.request('GET', '/patient/active').subscribe();
    http.expectOne(endpoint).flush({ access_token: 'renewed', expires_in: 300 });
    const read = http.expectOne(api + '/patient/active');
    expect(read.request.headers.get('Authorization')).toBe('Bearer renewed');
    read.flush({});
  });

  it('ends the session when the provider rejects the refresh token', () => {
    spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    portal.request('GET', '/active').subscribe({ error: () => {} });
    http.expectOne(api + '/active').flush(null, { status: 401, statusText: 'Unauthorized' });
    http.expectOne(endpoint).flush({ error: 'invalid_grant' }, { status: 400, statusText: 'Bad Request' });
    expect(portal.expired).toBeTrue();
    http.expectNone(api + '/active');
  });
});
