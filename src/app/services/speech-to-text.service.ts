import { Injectable, OnDestroy } from '@angular/core';
import { Subject } from 'rxjs';
import { environment } from '../../environments/environment';

export interface TranscriptEvent {
  type: 'partial' | 'final';
  text: string;
  confidence?: number;
}

export type RecordingStatus = 'idle' | 'connecting' | 'recording' | 'stopping' | 'error';

@Injectable({
  providedIn: 'root'
})
export class SpeechToTextService implements OnDestroy {

  private socket: WebSocket | null = null;
  private audioContext: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private audioStream: MediaStream | null = null;

  transcript$ = new Subject<TranscriptEvent>();
  status$ = new Subject<RecordingStatus>();
  error$ = new Subject<string>();

  private readonly API_KEY = environment.assemblyAiApiKey;
  private readonly SAMPLE_RATE = 16000;

  async startRecording(): Promise<void> {
    try {
      this.status$.next('connecting');

      // Request microphone access
      this.audioStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: this.SAMPLE_RATE,
          echoCancellation: true,
          noiseSuppression: true
        }
      });

      // Get temporary AssemblyAI real-time token
      const token = await this.getRealtimeToken();

      // Open WebSocket to AssemblyAI streaming API (v3)
      const wsUrl = `wss://streaming.assemblyai.com/v3/ws?speech_model=universal-streaming-english&sample_rate=${this.SAMPLE_RATE}&encoding=pcm_s16le&token=${token}`;
      this.socket = new WebSocket(wsUrl);

      this.socket.onopen = () => {
        console.log('WebSocket connected');
        this.status$.next('recording');
        this.startAudioStreaming();
      };

      this.socket.onmessage = (event) => {
        const data = JSON.parse(event.data);
        console.log('WS message:', data.type, data);

        if (data.type === 'Turn') {
          if (data.end_of_turn) {
            this.transcript$.next({ type: 'final', text: data.transcript });
          } else {
            this.transcript$.next({ type: 'partial', text: data.transcript });
          }
        } else if (data.type === 'Begin') {
          console.log('Session started:', data.id);
        } else if (data.type === 'Termination') {
          console.log('Session terminated');
        }
      };

      this.socket.onerror = (err) => {
        console.error('WebSocket error:', err);
        this.error$.next('WebSocket connection error. Please check your API key and internet connection.');
        this.status$.next('error');
        this.cleanup();
      };

      this.socket.onclose = (event) => {
        console.log('WebSocket closed:', event.code, event.reason);
        if (event.code !== 1000) {
          this.error$.next(`Connection closed unexpectedly (code: ${event.code})`);
          this.status$.next('error');
        } else {
          this.status$.next('idle');
        }
        this.cleanup();
      };

    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown error occurred';
      this.error$.next(`Failed to start recording: ${message}`);
      this.status$.next('error');
      this.cleanup();
    }
  }

  stopRecording(): void {
    this.status$.next('stopping');

    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ type: 'Terminate' }));
      this.socket.close(1000, 'User stopped recording');
    }

    this.cleanup();
    this.status$.next('idle');
  }

  private async startAudioStreaming(): Promise<void> {
    if (!this.audioStream) return;

    this.audioContext = new AudioContext({ sampleRate: this.SAMPLE_RATE });
    this.sourceNode = this.audioContext.createMediaStreamSource(this.audioStream);

    // Register AudioWorklet for PCM16 conversion with buffering
    // Buffer 100ms of audio (1600 samples at 16kHz) before sending
    const workletCode = `
      class PCM16Processor extends AudioWorkletProcessor {
        constructor() {
          super();
          this.buffer = new Float32Array(0);
          this.CHUNK_SIZE = 1600; // 100ms at 16kHz
        }
        process(inputs) {
          const input = inputs[0];
          if (input.length > 0) {
            const samples = input[0];
            const newBuffer = new Float32Array(this.buffer.length + samples.length);
            newBuffer.set(this.buffer);
            newBuffer.set(samples, this.buffer.length);
            this.buffer = newBuffer;

            while (this.buffer.length >= this.CHUNK_SIZE) {
              const chunk = this.buffer.slice(0, this.CHUNK_SIZE);
              this.buffer = this.buffer.slice(this.CHUNK_SIZE);
              const pcm16 = new Int16Array(chunk.length);
              for (let i = 0; i < chunk.length; i++) {
                const s = Math.max(-1, Math.min(1, chunk[i]));
                pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
              }
              this.port.postMessage(pcm16.buffer, [pcm16.buffer]);
            }
          }
          return true;
        }
      }
      registerProcessor('pcm16-processor', PCM16Processor);
    `;
    const blob = new Blob([workletCode], { type: 'application/javascript' });
    const workletUrl = URL.createObjectURL(blob);

    await this.audioContext.audioWorklet.addModule(workletUrl);
    URL.revokeObjectURL(workletUrl);

    this.workletNode = new AudioWorkletNode(this.audioContext, 'pcm16-processor');
    this.workletNode.port.onmessage = (event) => {
      if (this.socket && this.socket.readyState === WebSocket.OPEN) {
        this.socket.send(event.data);
      }
    };

    this.sourceNode.connect(this.workletNode);
    this.workletNode.connect(this.audioContext.destination);
  }

  private async getRealtimeToken(): Promise<string> {
    const response = await fetch('/assemblyai-streaming/v3/token?expires_in_seconds=480', {
      method: 'GET',
      headers: {
        'Authorization': this.API_KEY
      }
    });

    if (!response.ok) {
      throw new Error(`Failed to get realtime token: ${response.statusText}`);
    }

    const data = await response.json();
    return data.token;
  }

  private cleanup(): void {
    if (this.workletNode) {
      this.workletNode.disconnect();
      this.workletNode = null;
    }

    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }

    if (this.audioContext) {
      this.audioContext.close();
      this.audioContext = null;
    }

    if (this.audioStream) {
      this.audioStream.getTracks().forEach(track => track.stop());
      this.audioStream = null;
    }
  }

  ngOnDestroy(): void {
    this.stopRecording();
    this.transcript$.complete();
    this.status$.complete();
    this.error$.complete();
  }
}
