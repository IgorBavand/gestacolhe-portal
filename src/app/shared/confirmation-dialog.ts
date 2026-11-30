import { CommonModule } from '@angular/common';
import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild } from '@angular/core';
import { Subscription } from 'rxjs';
import { Confirmation, ConfirmationRequest } from '../core/confirmation';

@Component({
  selector: 'app-confirmation-dialog', standalone: true, imports: [CommonModule],
  template: `
    <dialog #dialog aria-labelledby="confirmation-title" aria-describedby="confirmation-description" (cancel)="$event.preventDefault(); answer(false)">
      <h2 id="confirmation-title">{{request?.title}}</h2>
      <p id="confirmation-description">{{request?.description}}</p>
      <div class="inline">
        <button type="button" autofocus (click)="answer(false)">{{request?.cancel}}</button>
        <button type="button" (click)="answer(true)">{{request?.accept}}</button>
      </div>
    </dialog>
  `
})
export class ConfirmationDialog implements AfterViewInit, OnDestroy {
  @ViewChild('dialog', { static: true }) dialog!: ElementRef<HTMLDialogElement>;
  request?: ConfirmationRequest;
  private subscription?: Subscription;

  constructor(private confirmation: Confirmation) {}
  ngAfterViewInit() {
    this.subscription = this.confirmation.requests.subscribe(request => {
      if (this.request) { request.resolve(false); return; }
      this.request = request;
      this.dialog.nativeElement.showModal();
    });
  }
  ngOnDestroy() { this.subscription?.unsubscribe(); this.request?.resolve(false); }
  answer(value: boolean) {
    this.dialog.nativeElement.close();
    this.request?.resolve(value);
    this.request = undefined;
  }
}
