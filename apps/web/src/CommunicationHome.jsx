import React from 'react';

export default function CommunicationHome() {
  return <main className="communication-home">
    <div className="eyebrow">ISL Connect · Research preview</div>
    <h1>Choose how you<br />want to communicate.</h1>
    <p className="home-lead">Speak, watch, or build a message. Select a mode to get started.</p>
    <div className="mode-cards">
      <a className="mode-card" href="/?mode=voice-to-sign"><span className="mode-icon" aria-hidden="true">01</span>
        <h2>Voice → Sign</h2><p>Speak a short phrase, review the caption, and play signs with your avatar.</p><strong>Use voice to sign <span aria-hidden="true">↗</span></strong></a>
      <a className="mode-card" href="/?mode=sign-to-voice"><span className="mode-icon" aria-hidden="true">02</span>
        <h2>Sign → Voice</h2><p>Try experimental letter and digit suggestions. Edit your message and confirm read-aloud.</p><strong>Use sign to voice <span aria-hidden="true">↗</span></strong></a>
    </div>
    <a className="call-entry" href="/?call=1"><span><strong>Try a two-person video call</strong><br />Share an invite and choose your communication mode inside the call.</span><span aria-hidden="true">↗</span></a>
    <p className="detail">Academic prototype. Signing output needs Deaf ISL review; sign recognition accuracy is unmeasured. Voice support depends on your browser. Camera and microphone access begin only when you choose to start them.</p>
  </main>;
}
