import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { RouterModule } from '@angular/router';
import { Portal } from './core/session';
import { Theme } from './core/theme';
import { IconComponent } from './shared/icon';
import { ConfirmationDialog } from './shared/confirmation-dialog';

@Component({
  selector: 'app-root', standalone: true, imports: [CommonModule, RouterModule, IconComponent, ConfirmationDialog],
  templateUrl: './app.component.html'
})
export class AppComponent implements OnInit {
  constructor(public portal: Portal, public theme: Theme) {}
  ngOnInit() { void this.portal.initialize(); }
}
