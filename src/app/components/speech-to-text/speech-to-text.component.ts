import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { Subscription } from 'rxjs';
import { SpeechToTextService, TranscriptEvent, RecordingStatus } from '../../services/speech-to-text.service';

@Component({
  selector: 'app-speech-to-text',
  templateUrl: './speech-to-text.component.html',
  styleUrls: ['./speech-to-text.component.scss'],
  standalone: false
})
export class SpeechToTextComponent implements OnInit, OnDestroy {

  status: RecordingStatus = 'idle';
  finalTranscript = '';
  partialTranscript = '';
  errorMessage = '';
  wordCount = 0;

  private subscriptions = new Subscription();

  constructor(
    private speechService: SpeechToTextService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.subscriptions.add(
      this.speechService.status$.subscribe((status) => {
        this.status = status;
        if (status === 'recording') {
          this.errorMessage = '';
        }
        this.cdr.detectChanges();
      })
    );

    this.subscriptions.add(
      this.speechService.transcript$.subscribe((event: TranscriptEvent) => {
        if (event.type === 'partial') {
          this.partialTranscript = event.text;
        } else if (event.type === 'final' && event.text.trim()) {
          this.finalTranscript += (this.finalTranscript ? ' ' : '') + event.text;
          this.partialTranscript = '';
          this.wordCount = this.finalTranscript.trim().split(/\s+/).filter(w => w).length;
        }
        this.cdr.detectChanges();
      })
    );

    this.subscriptions.add(
      this.speechService.error$.subscribe((err) => {
        this.errorMessage = err;
        this.cdr.detectChanges();
      })
    );
  }

  get isRecording(): boolean {
    return this.status === 'recording';
  }

  get isConnecting(): boolean {
    return this.status === 'connecting';
  }

  get isStopping(): boolean {
    return this.status === 'stopping';
  }

  get displayText(): string {
    const combined = this.finalTranscript + (this.partialTranscript ? ' ' + this.partialTranscript : '');
    return combined.trim();
  }

  get statusLabel(): string {
    const labels: Record<RecordingStatus, string> = {
      idle: 'Ready',
      connecting: 'Connecting...',
      recording: 'Recording',
      stopping: 'Stopping...',
      error: 'Error'
    };
    return labels[this.status];
  }

  startRecording(): void {
    this.speechService.startRecording();
  }

  stopRecording(): void {
    this.speechService.stopRecording();
  }

  clearTranscript(): void {
    this.finalTranscript = '';
    this.partialTranscript = '';
    this.wordCount = 0;
    this.errorMessage = '';
  }

  copyToClipboard(): void {
    if (this.finalTranscript) {
      navigator.clipboard.writeText(this.finalTranscript);
    }
  }

  ngOnDestroy(): void {
    if (this.isRecording) {
      this.speechService.stopRecording();
    }
    this.subscriptions.unsubscribe();
  }
}
