import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { Portal } from '../../core/session';
import { QueueComponent } from './queue';

describe('Video queue summary', () => {
  async function render(countAvailable = true, canProvideTelecare = true) {
    const records = jasmine.createSpy('records').and.callFake((_method: string, path: string) => {
      if (path === '/telecare/physician/queue') {
        return countAvailable ? of({ waiting: 2 }) : throwError(() => new HttpErrorResponse({ status: 503 }));
      }
      if (path === '/telecare/physician/active') return of(null);
      if (path.startsWith('/encounters?')) return of([]);
      throw new Error('Requisição inesperada: ' + path);
    });
    await TestBed.configureTestingModule({
      imports: [QueueComponent],
      providers: [provideRouter([]), {
        provide: Portal,
        useValue: { unit: { canProvideTelecare }, demoActive: false, queueFilter: { status: 'WAITING', offset: 0 }, records }
      }]
    }).compileComponents();
    const fixture = TestBed.createComponent(QueueComponent);
    fixture.detectChanges();
    return { records, page: fixture.nativeElement as HTMLElement };
  }

  it('shows the video queue independently from the empty general queue', async () => {
    const { records, page } = await render();
    expect(records).toHaveBeenCalledWith('GET', '/telecare/physician/queue');
    expect(records).toHaveBeenCalledWith('GET', '/encounters?status=WAITING&limit=20&offset=0');
    expect(page.textContent).toContain('2 pacientes em espera');
    expect(page.textContent).toContain('Nenhum atendimento em espera');
    expect(page.querySelector('a[href="/teleatendimento/medico"]')).not.toBeNull();
  });

  it('reports a failed queue request without reporting zero patients', async () => {
    const { page } = await render(false);
    const panel = page.querySelector('[aria-labelledby="video-queue-title"]')!;
    expect(panel.querySelector('[role="alert"]')).not.toBeNull();
    expect(panel.textContent).not.toContain('0 pacientes em espera');
  });

  it('only loads the video queue for physicians authorized by the backend', async () => {
    const { page, records } = await render(true, false);
    expect(records).not.toHaveBeenCalledWith('GET', '/telecare/physician/queue');
    expect(page.querySelector('#video-queue-title')).toBeNull();
  });
});
