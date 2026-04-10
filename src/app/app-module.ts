import { NgModule, provideBrowserGlobalErrorListeners } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { CommonModule } from '@angular/common';

// Angular Material Modules
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatTooltipModule } from '@angular/material/tooltip';

import { AppRoutingModule } from './app-routing-module';
import { App } from './app';
import { SpeechToTextComponent } from './components/speech-to-text/speech-to-text.component';
import { SpeechToTextService } from './services/speech-to-text.service';

@NgModule({
  declarations: [
    App,
    SpeechToTextComponent
  ],
  imports: [
    BrowserModule,
    BrowserAnimationsModule,
    CommonModule,
    AppRoutingModule,
    MatIconModule,
    MatButtonModule,
    MatCardModule,
    MatTooltipModule
  ],
  providers: [
    provideBrowserGlobalErrorListeners(),
    SpeechToTextService
  ],
  bootstrap: [App]
})
export class AppModule { }
