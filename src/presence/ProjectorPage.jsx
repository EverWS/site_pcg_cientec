import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PRESENCE_ENDPOINT } from '../content.js';
import { callPresence } from './api.js';
import OrganizerLogin, {
  LOGIN_ERRORS,
  useOrganizerKey,
} from './OrganizerLogin.jsx';
import PresenceLayout from './PresenceLayout.jsx';
import {
  checkinUrl,
  currentSession,
  findSession,
  sessions,
} from './sessions.js';

const ROTATION_MS = 30000;

// Busca no script o código do giro atual enquanto `active` estiver ligado e
// agenda a próxima busca para logo depois da troca.
function useRotatingToken(sessionId, key, active, onForbidden) {
  const [state, setState] = useState({ token: '', rotatesAt: 0, window: '' });
  useEffect(() => {
    if (!active) {
      setState({ token: '', rotatesAt: 0, window: '' });
      return undefined;
    }
    let alive = true;
    let timer;
    async function tick() {
      const response = await callPresence({
        action: 'token',
        key,
        session: sessionId,
      });
      if (!alive) return;
      if (response.ok) {
        setState({
          token: response.token,
          rotatesAt: Date.now() + response.rotatesIn,
          window: response.window,
          error: '',
        });
        timer = setTimeout(tick, Math.max(response.rotatesIn + 400, 2000));
      } else if (response.error === 'forbidden') {
        onForbidden();
      } else {
        setState((previous) => ({ ...previous, error: response.error }));
        timer = setTimeout(tick, 3000);
      }
    }
    tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [sessionId, key, active, onForbidden]);
  return state;
}

function useQrImage(url) {
  const [image, setImage] = useState('');
  useEffect(() => {
    if (!url) {
      setImage('');
      return undefined;
    }
    let alive = true;
    import('qrcode').then(({ default: QRCode }) =>
      QRCode.toDataURL(url, {
        errorCorrectionLevel: 'M',
        margin: 2,
        width: 900,
        color: { dark: '#061830', light: '#ffffff' },
      }).then((data) => alive && setImage(data)),
    );
    return () => {
      alive = false;
    };
  }, [url]);
  return image;
}

// Fração do giro que ainda resta (1 → 0), para a barra de tempo.
function useRemaining(rotatesAt) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  return rotatesAt
    ? Math.max(0, Math.min(1, (rotatesAt - now) / ROTATION_MS))
    : 0;
}

// QR Code com título e barra de tempo. `compact` = janela flutuante.
function QrDisplay({ session, image, remaining, compact = false }) {
  return (
    <div className={`qr-display ${compact ? 'is-compact' : ''}`}>
      {!compact && (
        <div className="qr-display-head">
          <p className="qr-time">
            {session.start}–{session.end}
          </p>
          <h2>{session.title}</h2>
          {session.detail && <p className="qr-detail">{session.detail}</p>}
        </div>
      )}
      {image ? (
        <img src={image} alt={`QR Code de presença: ${session.label}`} />
      ) : (
        <div className="qr-placeholder" aria-hidden="true" />
      )}
      <div className="qr-timer" aria-hidden="true">
        <span style={{ transform: `scaleX(${remaining})` }} />
      </div>
      <p className="qr-instruction">
        {compact
          ? 'Presença: aponte a câmera'
          : 'Aponte a câmera do celular para confirmar sua presença'}
      </p>
    </div>
  );
}

// Copia as folhas de estilo (arquivos .css do próprio site) para a janela
// flutuante. Elementos <style> inline seriam bloqueados pela CSP.
function copyStyles(target) {
  document.querySelectorAll('link[rel="stylesheet"]').forEach((link) => {
    const copy = target.document.createElement('link');
    copy.rel = 'stylesheet';
    copy.href = link.href;
    target.document.head.append(copy);
  });
  target.document.title = 'QR Code de presença';
  target.document.body.className = 'qr-floating';
}

// Página do projetor (/projetor): mostra o QR Code que muda a cada 30 s.
export default function ProjectorPage() {
  const [key, login, logout, keyError] = useOrganizerKey();
  const [sessionId, setSessionId] = useState(() => currentSession().id);
  const [showing, setShowing] = useState(true);
  const [floating, setFloating] = useState(null);
  const [floatError, setFloatError] = useState('');
  const stageRef = useRef(null);
  const session = findSession(sessionId);

  const live = useRotatingToken(
    sessionId,
    key,
    Boolean(key) && showing,
    logout,
  );
  const image = useQrImage(live.token ? checkinUrl(sessionId, live.token) : '');
  const remaining = useRemaining(live.rotatesAt);

  useEffect(() => () => floating?.close(), [floating]);

  async function openFloating() {
    let target = null;
    try {
      if ('documentPictureInPicture' in window) {
        target = await window.documentPictureInPicture.requestWindow({
          width: 300,
          height: 380,
        });
      } else {
        target = window.open('', 'qr-presenca', 'width=320,height=420');
        target?.document.body.replaceChildren();
      }
    } catch {
      target = null;
    }
    if (!target) {
      setFloatError(
        'O navegador não abriu a janela flutuante. Use o Chrome ou o Edge atualizados, ou a Tela cheia.',
      );
      return;
    }
    setFloatError('');
    copyStyles(target);
    target.addEventListener('pagehide', () => setFloating(null));
    setFloating(target);
  }

  // Confere a senha pedindo o primeiro código antes de abrir o projetor.
  async function checkKey(value) {
    const response = await callPresence({
      action: 'token',
      key: value,
      session: sessionId,
    });
    if (!response.ok)
      return LOGIN_ERRORS[response.error] || LOGIN_ERRORS.default;
    login(value);
    return '';
  }

  if (!PRESENCE_ENDPOINT || !key) {
    return (
      <PresenceLayout title="Projetor">
        <OrganizerLogin
          title="QR Code no projetor."
          action="Abrir projetor"
          onSubmit={checkKey}
          error={keyError}
        />
      </PresenceLayout>
    );
  }

  const outside =
    live.window === 'not_open'
      ? 'Ainda é cedo: os celulares só aceitam a partir de 30 min antes do início.'
      : live.window === 'closed'
        ? 'Horário encerrado: os celulares não aceitam mais esta apresentação.'
        : '';

  return (
    <PresenceLayout title="Projetor" wide>
      <section className="presence-card projector-controls">
        <div className="projector-row">
          <label htmlFor="projector-session">Apresentação</label>
          <select
            id="projector-session"
            value={sessionId}
            onChange={(event) => setSessionId(event.target.value)}
          >
            {sessions.map((item) => (
              <option key={item.id} value={item.id}>
                {item.start} · {item.label}
              </option>
            ))}
          </select>
        </div>
        <div className="organizer-actions">
          <button
            className="form-submit"
            onClick={() => setShowing((value) => !value)}
          >
            {showing ? 'Ocultar QR Code' : 'Mostrar QR Code'}
          </button>
          <button
            className="text-button"
            disabled={!showing}
            onClick={() => stageRef.current?.requestFullscreen?.()}
          >
            Tela cheia
          </button>
          <button
            className="text-button"
            disabled={!showing || Boolean(floating)}
            onClick={openFloating}
          >
            Janela flutuante
          </button>
          <a className="text-button" href="/organizacao">
            Planilha de presenças
          </a>
        </div>
        {outside && (
          <p className="form-error" role="status">
            {outside}
          </p>
        )}
        {floatError && (
          <p className="form-error" role="status">
            {floatError}
          </p>
        )}
        {live.error && (
          <p className="form-error" role="status">
            Sem conexão com o script. Tentando de novo…
          </p>
        )}
        <p className="form-notice">
          Com o QR Code oculto, nenhum código válido é gerado: ninguém consegue
          confirmar presença nesta apresentação. A janela flutuante fica por
          cima dos slides; arraste-a para um canto da tela do projetor.
        </p>
      </section>

      {showing && (
        <div className="projector-stage" ref={stageRef}>
          <QrDisplay session={session} image={image} remaining={remaining} />
        </div>
      )}

      {floating &&
        showing &&
        createPortal(
          <QrDisplay
            session={session}
            image={image}
            remaining={remaining}
            compact
          />,
          floating.document.body,
        )}
    </PresenceLayout>
  );
}
