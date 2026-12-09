/** One WebRTC peer and its reconnecting signalling channel. */
export function openCall(seat, stream, callbacks) {
  let socket;
  let peer;
  let stopped = false;
  let peerPresent = false;
  let makingOffer = false;
  let ignoreOffer = false;
  let settingRemoteAnswer = false;
  let pendingCandidates = [];
  let retryTimer;
  let retryCount = 0;
  const polite = seat.role === 'guest';

  function send(message) {
    if (socket?.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(message));
    return true;
  }

  function clearPeer() {
    if (peer) {
      peer.onconnectionstatechange = null;
      peer.oniceconnectionstatechange = null;
      peer.onnegotiationneeded = null;
      peer.close();
      peer = null;
    }
    pendingCandidates = [];
    makingOffer = false;
    ignoreOffer = false;
    settingRemoteAnswer = false;
    callbacks.onRemote(null);
  }

  async function negotiate() {
    if (!peer || !peerPresent || makingOffer || peer.signalingState !== 'stable') return;
    const connection = peer;
    try {
      makingOffer = true;
      await connection.setLocalDescription();
      if (connection === peer) send({ type: 'description', description: connection.localDescription });
    } catch (error) {
      if (connection === peer) callbacks.onError('Could not negotiate the call. Select Reconnect.');
    } finally {
      if (connection === peer) makingOffer = false;
    }
  }

  function createPeer() {
    const connection = new RTCPeerConnection({ iceServers: seat.ice_servers });
    peer = connection;
    const remote = new MediaStream();
    for (const track of stream.getTracks()) connection.addTrack(track, stream);
    if (seat.role === 'host') {
      for (const kind of ['audio', 'video']) {
        if (!stream.getTracks().some(track => track.kind === kind)) {
          connection.addTransceiver(kind, { direction: 'recvonly' });
        }
      }
    }
    connection.ontrack = ({ track }) => {
      if (peer !== connection) return;
      if (!remote.getTracks().includes(track)) remote.addTrack(track);
      callbacks.onRemote(remote);
    };
    connection.onicecandidate = ({ candidate }) => {
      if (connection === peer) send({ type: 'candidate', candidate: candidate?.toJSON() ?? null });
    };
    connection.onnegotiationneeded = () => {
      if (seat.role === 'host' || connection.remoteDescription) negotiate();
    };
    connection.onconnectionstatechange = () => {
      if (connection !== peer) return;
      const state = connection.connectionState;
      callbacks.onStatus(state === 'connected' ? 'Connected'
        : state === 'failed' ? 'Connection failed. Select Reconnect.'
          : state === 'disconnected' ? 'Network interrupted. Reconnecting...'
            : 'Connecting video...');
    };
    connection.oniceconnectionstatechange = () => {
      if (connection === peer && connection.iceConnectionState === 'failed') connection.restartIce();
    };
    return connection;
  }

  async function signal(message) {
    if (message.type === 'presence') {
      peerPresent = message.connected;
      if (!peerPresent) {
        clearPeer();
        callbacks.onStatus('Waiting for the other participant');
      } else {
        if (!peer) createPeer();
        callbacks.onStatus('Connecting video...');
        if (seat.role === 'host') await negotiate();
      }
      return;
    }
    if (message.type === 'description') {
      const connection = peer || createPeer();
      const description = message.description;
      const readyForOffer = !makingOffer && (connection.signalingState === 'stable' || settingRemoteAnswer);
      const collision = description.type === 'offer' && !readyForOffer;
      ignoreOffer = !polite && collision;
      if (ignoreOffer) return;
      settingRemoteAnswer = description.type === 'answer';
      try {
        await connection.setRemoteDescription(description);
      } finally {
        settingRemoteAnswer = false;
      }
      if (connection !== peer) return;
      for (const candidate of pendingCandidates) await connection.addIceCandidate(candidate);
      pendingCandidates = [];
      if (description.type === 'offer') {
        await connection.setLocalDescription();
        send({ type: 'description', description: connection.localDescription });
      }
      return;
    }
    if (message.type === 'candidate') {
      if (ignoreOffer) return;
      if (!peer?.remoteDescription) pendingCandidates.push(message.candidate);
      else await peer.addIceCandidate(message.candidate);
      return;
    }
    if (message.type === 'ended') {
      close();
      callbacks.onEnded();
      return;
    }
    callbacks.onEvent(message);
  }

  function connect() {
    if (stopped) return;
    const url = new URL('/v1/calls/rooms/' + seat.room + '/socket', location.origin);
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    socket = new WebSocket(url, ['isl-call', seat.ticket]);
    socket.onopen = () => {
      retryCount = 0;
      callbacks.onStatus('Waiting for the other participant');
    };
    // Process signalling in arrival order, including asynchronous SDP operations.
    let messages = Promise.resolve();
    socket.onmessage = ({ data }) => {
      messages = messages.then(() => signal(JSON.parse(data))).catch(() => {
        if (!stopped) callbacks.onError('The connection needs to recover. Select Reconnect if video stops.');
      });
    };
    socket.onclose = ({ code }) => {
      clearPeer();
      if (stopped) return;
      if (code === 4000) {
        close();
        callbacks.onEnded('This call is open in another tab.');
        return;
      }
      callbacks.onStatus('Reconnecting to the call...');
      retryTimer = setTimeout(connect, Math.min(1000 * 2 ** retryCount++, 10000));
    };
  }

  function close() {
    stopped = true;
    clearTimeout(retryTimer);
    socket?.close();
    clearPeer();
    stream.getTracks().forEach(track => track.stop());
  }

  connect();
  return {
    sendText(text) { return send({ type: 'text', text }); },
    reconnect() { socket?.close(); },
    close,
  };
}
