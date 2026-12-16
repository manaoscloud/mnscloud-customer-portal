import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { TranslocoPipe } from '@jsverse/transloco';

export type CdrRecordingDialogData = {
  url: string;
  source: string;
  destination: string;
  startedAt: string;
};

@Component({
  selector: 'mcp-voip-cdr-recording-dialog',
  standalone: true,
  imports: [DatePipe, MatDialogModule, MatButtonModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'voip.recording.dialogTitle' | transloco }}</h2>
    <mat-dialog-content class="recording-content">
      <p class="call-meta">
        <span>{{ data.source }} → {{ data.destination }}</span>
        @if (data.startedAt) {
          <span> · {{ data.startedAt | date: 'short' }}</span>
        }
      </p>
      @if (url(); as recordingUrl) {
        <audio class="audio-player" controls [src]="recordingUrl"></audio>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton="filled" type="button" (click)="close()">
        {{ 'voip.actions.close' | transloco }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [`
    .recording-content {
      display: grid;
      gap: 12px;
      min-width: min(360px, 100%);
    }
    .call-meta {
      margin: 0;
      color: var(--text-secondary, #666);
      font-size: 0.9rem;
    }
    .audio-player {
      width: 100%;
    }
  `],
})
export class VoipCdrRecordingDialogComponent implements OnDestroy {
  readonly data = inject<CdrRecordingDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<VoipCdrRecordingDialogComponent>>(MatDialogRef);

  readonly url = signal(this.data.url);

  close() {
    this.clearUrl();
    this.ref.close();
  }

  ngOnDestroy() {
    this.clearUrl();
  }

  private clearUrl() {
    const currentUrl = this.url();
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    this.url.set('');
    this.data.url = '';
  }
}
