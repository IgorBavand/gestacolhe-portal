import { Component, Input } from '@angular/core';

const paths: Record<string, string> = {
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42',
  moon: 'M20.9 13.35A9 9 0 1 1 10.65 3.1a7 7 0 0 0 10.25 10.25Z',
  video: 'M15 8l6-3v14l-6-3M5 5h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z',
  'video-off': 'm3 3 18 18M9 5h4a2 2 0 0 1 2 2v4m0-3 6-3v10M3 8v9a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2',
  microphone: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 10v1a7 7 0 0 0 14 0v-1m-7 8v4m-4 0h8',
  'microphone-off': 'm3 3 18 18M9 5a3 3 0 0 1 6 0v6m-6-1v1a3 3 0 0 0 4 3m-8-4v1a7 7 0 0 0 12 5m2-4v-2m-7 8v4m-4 0h8',
  play: 'm8 5 12 7-12 7Z',
  hangup: 'M3 14c0-3 4-5 9-5s9 2 9 5v2h-5l-1-3H9l-1 3H3Z',
  brand: 'M3 12h4l3-7 4 14 3-7h4',
  queue: 'M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.9M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm4-4a4 4 0 0 1 0 8',
  team: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m9-14a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm9 9v6m-3-3h6',
  building: 'M3 21h18M5 21V7l7-4 7 4v14m-9 0v-5h4v5m-5-10h.01m6 0h.01',
  plus: 'M12 5v14M5 12h14',
  chevron: 'm9 18 6-6-6-6',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  back: 'M19 12H5m6-6-6 6 6 6',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2',
  refresh: 'M20 7v5h-5M4 17v-5h5m-4-2a8 8 0 0 1 13-5l2 3M4 16l2 3a8 8 0 0 0 13-5',
  logout: 'M10 17l5-5-5-5m5 5H3m9-8h7a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-7',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4m-4 4v2',
  check: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Zm-14 0 3 3 5-6',
  alert: 'M12 3 2 21h20L12 3Zm0 6v5m0 3h.01',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Zm-10-1v6m0-10h.01',
  octagon: 'M8 2h8l6 6v8l-6 6H8l-6-6V8l6-6Zm4 5v6m0 4h.01',
  minus: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM8 12h8',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM9 9a3 3 0 1 1 4 2.8c-1 .4-1 1-1 2.2m0 3h.01',
  sparkles: 'M9 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2 2-5Zm10 10 1 3 3 1-3 1-1 3-1-3-3-1 3-1 1-3Z',
  clipboard: 'M9 3h6v4H9zM9 5H5v16h14V5h-4M9 12h6m-6 4h6',
  document: 'M6 3h8l4 4v14H6ZM14 3v5h4M9 12h6m-6 4h6',
  prescription: 'M6 3h8l4 4v14H6ZM14 3v5h4M8 14h8m-4-4v8',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  'message-square': 'M4 4h16v12H9l-5 4Zm4 5h8m-8 3h5',
  calendar: 'M4 6h16v15H4zM4 10h16M8 3v5m8-5v5',
  search: 'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-2 4 6 6'
};
@Component({
  selector: 'app-icon', standalone: true,
  template: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path [attr.d]="path"/></svg>',
  styles: [':host{display:inline-flex;flex:none;vertical-align:middle}']
})
export class IconComponent {
  @Input() name = '';
  get path() { return paths[this.name]; }
}
