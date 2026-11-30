import { DOCUMENT } from '@angular/common';
import { Inject, Injectable, NgZone, OnDestroy } from '@angular/core';

type ThemePreference = 'system' | 'light' | 'dark';
const cookieName = 'gestacolhe_theme';

@Injectable({ providedIn: 'root' })
export class Theme implements OnDestroy {
  private preference: ThemePreference = 'system';
  private readonly system: MediaQueryList | undefined;
  private systemDark = false;
  private readonly systemChanged = (event: MediaQueryListEvent) => {
    this.zone.run(() => { this.systemDark = event.matches; });
  };

  constructor(@Inject(DOCUMENT) private document: Document, private zone: NgZone) {
    const saved = document.cookie.split(';').map(cookie => cookie.trim()).find(cookie => cookie.startsWith(cookieName + '='));
    const value = saved?.slice(cookieName.length + 1);
    if (value === 'light' || value === 'dark') this.preference = value;
    this.system = document.defaultView?.matchMedia('(prefers-color-scheme: dark)');
    this.systemDark = !!this.system?.matches;
    this.system?.addEventListener('change', this.systemChanged);
    this.apply();
  }

  get dark(): boolean {
    return this.preference === 'dark' || (this.preference === 'system' && this.systemDark);
  }

  toggle() {
    this.preference = this.dark ? 'light' : 'dark';
    const secure = this.document.location.protocol === 'https:' ? '; Secure' : '';
    this.document.cookie = `${cookieName}=${this.preference}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
    this.apply();
  }

  ngOnDestroy() {
    this.system?.removeEventListener('change', this.systemChanged);
  }

  private apply() {
    this.document.documentElement.dataset['theme'] = this.preference;
  }
}
