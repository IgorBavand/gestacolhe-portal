import { HttpErrorResponse } from '@angular/common/http';
import { FormGroup } from '@angular/forms';

export function applyFieldErrors(error: unknown, form: FormGroup, names: Record<string, string> = {}) {
  if (!(error instanceof HttpErrorResponse) || error.status !== 400 || !Array.isArray(error.error?.campos)) return;
  for (const field of error.error.campos) {
    if (typeof field !== 'string') continue;
    const key = field.split('.').pop()!;
    const control = form.get(names[key] || key);
    if (control) {
      control.setErrors({ ...control.errors, server: true });
      control.markAsTouched();
    }
  }
}

export function focusInvalid(host: HTMLElement) {
  requestAnimationFrame(() => {
    host.querySelector<HTMLElement>('input.ng-invalid, textarea.ng-invalid, select.ng-invalid')?.focus();
  });
}
