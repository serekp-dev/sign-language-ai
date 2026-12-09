import React, { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import './brand.css';
import Brand from './Brand.jsx';
import CameraTest from './CameraTest.jsx';
const AvatarTest = lazy(() => import('./AvatarTest.jsx'));
const VideoCall = lazy(() => import('./VideoCall.jsx'));
const Studio = lazy(() => import('./Studio.jsx'));

class PageBoundary extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <main>
      <Brand />
      <h1>Could not load ISL Connect</h1>
      <p role="alert">Part of the site could not start. Reload the page to try again.</p>
      <button onClick={() => location.reload()}>Reload page</button>
    </main>;
  }
}

async function api(path, options) {
  const response = await fetch('/v1' + path, options);
  if (response.status === 204) return null;
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(typeof data.detail === 'string' ? data.detail : 'Check the form and try again.');
    error.status = response.status;
    throw error;
  }
  return data;
}

function post(path, body) {
  return api(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function inviteCode(value) {
  const text = value.trim();
  try {
    return new URL(text).searchParams.get('invite') || text;
  } catch {
    return text;
  }
}

const demoMode = new URLSearchParams(location.search).has('demo');

function App() {
  const [user, setUser] = useState(undefined);
  const [mode, setMode] = useState('login');
  const [room, setRoom] = useState(null);
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get('invite') || '');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [pending, setPending] = useState(false);

  useEffect(() => {
    api('/auth/me').catch((failure) => {
      if (demoMode && failure.status === 401) return post('/auth/demo');
      throw failure;
    }).then(setUser).catch((failure) => {
      setUser(null);
      if (failure.status !== 401) setError('Could not reach the account service.');
    });
  }, []);

  useEffect(() => {
    if (!room || room.participants === 2) return;
    let active = true;
    const timer = setInterval(async () => {
      try {
        const updated = await api('/rooms/' + room.id);
        if (active) setRoom((current) => current?.id === updated.id &&
          current.participants !== updated.participants ? updated : current);
      } catch (failure) {
        if (active && failure.status === 404) {
          setRoom(null);
          setStatus('The room invitation expired.');
        }
      }
    }, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [room]);

  async function run(action) {
    setError('');
    setStatus('');
    setPending(true);
    try {
      await action();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  function authenticate(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    run(async () => setUser(await post('/auth/' + mode, body)));
  }

  function join(event) {
    event.preventDefault();
    run(async () => {
      setRoom(await post('/rooms/join', { code: inviteCode(code) }));
      history.replaceState(null, '', demoMode ? '/?demo=1'
        : import.meta.env.MODE === 'project-public' ? '/?accounts=1' : location.pathname);
      setCode('');
    });
  }

  const invite = room?.invite ? new URL((demoMode ? '/?demo=1&invite=' : '/?invite=') + room.invite, location.origin).href : '';

  return (
    <>
      <header className="header">
        <Brand href="/?accounts=1" />
        <nav className="connect-nav" aria-label="Communication tools"><a href="/?studio=1">Workspace</a><a href="/video-call">Video call</a></nav>
        {user && <button className="quiet" disabled={pending} onClick={() => run(async () => {
          await post('/auth/logout');
          setRoom(null);
          setUser(null);
          setMode('login');
        })}>Sign out</button>}
      </header>
      <main>
        <section className="intro" aria-labelledby="page-title">
          <div className="eyebrow">Indian Sign Language</div>
          <h1 id="page-title">Conversation rooms</h1>
          <p>Create a private room and invite one other person.</p><nav className="test-links" aria-label="Communication tools"><a href="/?studio=1">Open communication workspace</a><a href="/?camera=1">Test your webcam</a><a href="/?avatar=1">Test text to ISL</a></nav>
        </section>
        {error && <p className="notice error" role="alert">{error}</p>}
        {status && <p className="notice" role="status">{status}</p>}
        {user === undefined && <p role="status">Checking your session...</p>}
        {user === null && (
          <section className="card account">
            <h2>{mode === 'login' ? 'Sign in' : 'Create your account'}</h2>
            {code && <p>Sign in or create an account to accept your room invitation.</p>}
            <form onSubmit={authenticate}>
              <label>Email<input name="email" autoComplete="email" type="email" required maxLength="254" /></label>
              <label>Password<input name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength="12" maxLength="128" /></label>
              <button disabled={pending}>{mode === 'login' ? 'Sign in' : 'Create account'}</button>
            </form>
            <button className="quiet switch" disabled={pending} onClick={() => {
              setError('');
              setMode(mode === 'login' ? 'register' : 'login');
            }}>{mode === 'login' ? 'Create an account' : 'Back to sign in'}</button>
          </section>
        )}
        {user && (
          <>
            <div className="grid">
              <section className="card">
                <h2>Start a room</h2>
                <p>Generate an invitation that expires after one hour.</p>
                <button disabled={pending} onClick={() => run(async () => setRoom(await post('/rooms')))}>Create room</button>
              </section>
              <section className="card">
                <h2>Join a room</h2>
                <form onSubmit={join}>
                  <label>Invitation link or code<input value={code} onChange={(event) => setCode(event.target.value)} required /></label>
                  <button disabled={pending}>Join room</button>
                </form>
              </section>
            </div>
            {room && (
              <section className="card room">
                <h2>Your room</h2>
                <p role="status">{room.participants} of 2 participants admitted</p>
                <p>Invitation expires at {new Date(room.expires_at * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.</p>
                {invite && (
                  <div className="invite">
                    <label>Invitation link<input readOnly value={invite} onFocus={(event) => event.target.select()} /></label>
                    <button disabled={pending} onClick={() => run(async () => {
                      await navigator.clipboard.writeText(invite);
                      setStatus('Invitation copied.');
                    })}>Copy link</button>
                  </div>
                )}
                <p className="detail">This room supports invitations and participant access. Live calling is pending.</p>
              </section>
            )}
          </>
        )}
      </main>
    </>
  );
}

const selectedTest = new URLSearchParams(location.search);
let page = <App />;
if (selectedTest.has('studio')) page = <Studio />;
if (selectedTest.has('camera')) page = <CameraTest />;
if (selectedTest.has('avatar') || selectedTest.has('custom')) page = <AvatarTest />;
if (selectedTest.has('call') || location.pathname.startsWith('/join/')) page = <VideoCall />;
createRoot(document.getElementById('root')).render(
  <PageBoundary>
    <Suspense fallback={<main><Brand /><p role="status">Loading ISL Connect…</p></main>}>{page}</Suspense>
  </PageBoundary>,
);




