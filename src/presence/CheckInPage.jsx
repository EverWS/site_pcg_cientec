import { useCallback, useEffect, useRef, useState } from 'react';
import PrivacyModal from '../components/PrivacyModal.jsx';
import { CERTIFICATE_NOTE, PRESENCE_ENDPOINT } from '../content.js';
import { callPresence } from './api.js';
import PresenceLayout from './PresenceLayout.jsx';
import { OPENS_BEFORE_MIN, findSession, shiftTime } from './sessions.js';
import { deviceId, readJson, writeJson } from './storage.js';

const PARTICIPANT_KEY = 'mostra-cientec:participante';
const passKey = (id) => `mostra-cientec:passe:${id}`;

const SCAN_AGAIN =
  'Leia o QR Code exibido no telão da sala para confirmar a presença.';

function errorMessage(code, session) {
  switch (code) {
    case 'invalid':
      return 'Confira os dados: informe nome e sobrenome, um e-mail válido e, se tiver, a matrícula só com números.';
    case 'expired':
      return `Este QR Code expirou: ele muda a cada 30 segundos. ${SCAN_AGAIN}`;
    case 'device_used':
      return 'Este celular já confirmou a presença de outra pessoa nesta apresentação. Cada pessoa confirma pelo próprio celular; sem celular, procure a organização da mostra.';
    case 'not_open':
      return `A confirmação desta apresentação abre às ${shiftTime(session.start, -OPENS_BEFORE_MIN)}.`;
    case 'closed':
      return 'A confirmação de presença desta apresentação já foi encerrada. Procure a organização da mostra.';
    case 'unknown_session':
      return 'Este QR Code não corresponde a uma apresentação. Procure a organização da mostra.';
    case 'rate_limited':
      return 'Muitas confirmações seguidas com este e-mail. Aguarde alguns minutos e tente de novo.';
    default:
      return 'Não foi possível registrar agora. Verifique a internet e tente de novo.';
  }
}

// Passe guardado nesta aba (sobrevive a recarregar a página), se ainda vale.
function storedPass(id) {
  const saved = readJson('sessionStorage', passKey(id));
  return saved?.pass && saved.expiresAt > Date.now() + 30000 ? saved : null;
}

// Página aberta pelo QR Code do projetor: /presenca?a=<id>&t=<código>.
// Ao abrir, troca o código (que muda a cada 30 s) por um passe de 15 minutos
// para preencher o formulário.
export default function CheckInPage() {
  const [query] = useState(() => new URLSearchParams(window.location.search));
  const id = query.get('a') || '';
  const session = findSession(id);
  const [saved] = useState(() => readJson('localStorage', PARTICIPANT_KEY));
  const [access, setAccess] = useState(() =>
    session && !query.get('t') && storedPass(id)
      ? { phase: 'ready', ...storedPass(id) }
      : { phase: query.get('t') ? 'opening' : 'blocked', message: SCAN_AGAIN },
  );
  const [status, setStatus] = useState('idle'); // idle | sending | done | error
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const closePrivacy = useCallback(() => setPrivacyOpen(false), []);
  const opened = useRef(false);

  useEffect(() => {
    const token = query.get('t');
    if (!session || !token || opened.current || !PRESENCE_ENDPOINT) return;
    opened.current = true;
    // Tira o código da barra de endereço: o link copiado não serve a ninguém.
    window.history.replaceState(
      null,
      '',
      `/presenca?a=${encodeURIComponent(id)}`,
    );
    callPresence({
      action: 'open',
      session: id,
      token,
      device: deviceId(),
    }).then((response) => {
      if (response.ok) {
        const pass = { pass: response.pass, expiresAt: response.expiresAt };
        writeJson('sessionStorage', passKey(id), pass);
        setAccess({ phase: 'ready', ...pass });
      } else {
        setAccess({
          phase: 'blocked',
          message: errorMessage(response.error, session),
        });
      }
    });
  }, [id, query, session]);

  if (!session) {
    return (
      <PresenceLayout title="Presença">
        <section className="presence-card">
          <span className="eyebrow">Confirmação de presença</span>
          <h1>QR Code não reconhecido.</h1>
          <p className="presence-lead">
            Leia de novo o QR Code exibido no telão da sala. Se o problema
            continuar, procure a organização da mostra.
          </p>
          <a className="form-submit" href="/">
            Ir para o site da mostra <span aria-hidden="true">↗</span>
          </a>
        </section>
      </PresenceLayout>
    );
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (status === 'sending') return;
    const data = new FormData(event.currentTarget);
    const participant = {
      registration: String(data.get('registration') || '').replace(/\D/g, ''),
      name: String(data.get('name') || '')
        .trim()
        .replace(/\s+/g, ' '),
      email: String(data.get('email') || '')
        .trim()
        .toLowerCase(),
    };

    if (!participant.name.includes(' ')) {
      setError('Informe o nome completo, com sobrenome.');
      setStatus('error');
      return;
    }

    writeJson(
      'localStorage',
      PARTICIPANT_KEY,
      data.get('remember') ? participant : null,
    );
    setStatus('sending');
    setError('');
    const response = await callPresence({
      action: 'checkin',
      session: session.id,
      pass: access.pass,
      device: deviceId(),
      website: String(data.get('website') || ''),
      ...participant,
    });

    if (response.ok) {
      writeJson('sessionStorage', passKey(id), null);
      setResult({ ...participant, duplicate: response.duplicate });
      setStatus('done');
      window.scrollTo({ top: 0 });
    } else if (response.error === 'expired') {
      writeJson('sessionStorage', passKey(id), null);
      setAccess({
        phase: 'blocked',
        message:
          'O tempo para enviar o formulário acabou (15 minutos). Leia de novo o QR Code do telão; seus dados continuam preenchidos.',
      });
      setStatus('idle');
    } else {
      setError(errorMessage(response.error, session));
      setStatus('error');
    }
  }

  const sending = status === 'sending';

  let body;
  if (status === 'done') {
    body = (
      <div className="success-state presence-success" role="status">
        <span>✓</span>
        <h2>
          {result.duplicate
            ? 'Sua presença já estava confirmada.'
            : 'Presença confirmada!'}
        </h2>
        <p>
          {result.name}
          {result.registration && ` · matrícula ${result.registration}`}
        </p>
        <p>{CERTIFICATE_NOTE}</p>
        <p className="form-notice">
          Na próxima apresentação, leia o QR Code do telão de novo: seus dados
          já vêm preenchidos se você pediu para lembrá-los.
        </p>
      </div>
    );
  } else if (!PRESENCE_ENDPOINT) {
    body = (
      <p className="form-error" role="alert">
        A confirmação de presença ainda não está disponível. Procure a
        organização da mostra.
      </p>
    );
  } else if (access.phase === 'opening') {
    body = (
      <p className="presence-lead" role="status">
        Validando o QR Code…
      </p>
    );
  } else if (access.phase === 'blocked') {
    body = (
      <p className="form-error presence-blocked" role="alert">
        {access.message}
      </p>
    );
  } else {
    body = (
      <form onSubmit={handleSubmit} aria-busy={sending}>
        <p className="presence-lead">
          QR Code validado. Preencha e envie até as{' '}
          {new Date(access.expiresAt).toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'America/Sao_Paulo',
          })}
          .
        </p>
        <label htmlFor="checkin-registration">
          Matrícula <span>opcional · só números</span>
        </label>
        <input
          id="checkin-registration"
          name="registration"
          inputMode="numeric"
          autoComplete="off"
          pattern="\d{5,12}"
          maxLength={12}
          defaultValue={saved?.registration || ''}
          placeholder="Se você é estudante da UFSC"
          title="Somente números, de 5 a 12 dígitos"
        />
        <label htmlFor="checkin-name">Nome completo</label>
        <input
          id="checkin-name"
          name="name"
          autoComplete="name"
          required
          minLength={5}
          maxLength={120}
          defaultValue={saved?.name || ''}
          placeholder="Como deve sair no certificado"
        />
        <label htmlFor="checkin-email">E-mail</label>
        <input
          id="checkin-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          defaultValue={saved?.email || ''}
          placeholder="voce@exemplo.com"
        />
        <label className="presence-check">
          <input type="checkbox" name="remember" defaultChecked />
          Lembrar meus dados neste aparelho
        </label>
        {/* Campo-isca invisível para pessoas; robôs costumam preenchê-lo. */}
        <div className="form-trap" aria-hidden="true">
          <label htmlFor="checkin-website">Não preencha</label>
          <input
            id="checkin-website"
            name="website"
            tabIndex={-1}
            autoComplete="off"
          />
        </div>
        <p className="form-notice">
          Seus dados são usados para registrar a presença e emitir o
          certificado. Cada celular confirma uma pessoa por apresentação.{' '}
          <button
            type="button"
            className="inline-link"
            onClick={() => setPrivacyOpen(true)}
          >
            Aviso de privacidade
          </button>
        </p>
        {status === 'error' && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="form-submit" type="submit" disabled={sending}>
          {sending ? 'Registrando…' : 'Confirmar presença'}{' '}
          <span aria-hidden="true">✓</span>
        </button>
      </form>
    );
  }

  return (
    <PresenceLayout title="Presença">
      <section className="presence-card">
        <span className="eyebrow">Confirmação de presença</span>
        <p className="presence-time">
          {session.start}–{session.end}
        </p>
        <h1>{session.title}</h1>
        {session.detail && <p className="presence-detail">{session.detail}</p>}
        {body}
      </section>
      {privacyOpen && <PrivacyModal onClose={closePrivacy} />}
    </PresenceLayout>
  );
}
