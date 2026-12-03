import { useCallback, useState } from 'react';
import { PRESENCE_ENDPOINT } from '../content.js';
import { readJson, writeJson } from './storage.js';

const KEY = 'mostra-cientec:chave-organizacao';

export const LOGIN_ERRORS = {
  forbidden: 'Senha incorreta.',
  rate_limited:
    'Muitas tentativas com senha errada. Aguarde uma hora e tente de novo.',
  default: 'Não foi possível falar com o script. Tente de novo.',
};

// Senha da organização guardada só nesta aba (sessionStorage): vale para
// /projetor e /organizacao até a aba ser fechada.
export function useOrganizerKey() {
  const [state, setState] = useState(() => ({
    key: readJson('sessionStorage', KEY) || '',
    error: '',
  }));
  const login = useCallback((key) => {
    writeJson('sessionStorage', KEY, key);
    setState({ key, error: '' });
  }, []);
  const logout = useCallback((error = 'forbidden') => {
    writeJson('sessionStorage', KEY, null);
    setState({ key: '', error: LOGIN_ERRORS[error] || LOGIN_ERRORS.default });
  }, []);
  return [state.key, login, logout, state.error];
}

// Formulário de senha. `onSubmit` pode devolver uma mensagem de erro.
export default function OrganizerLogin({ title, action, onSubmit, error }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage((await onSubmit(value)) || '');
    setBusy(false);
  }

  const shown = message || error;

  return (
    <section className="presence-card">
      <span className="eyebrow">Organização</span>
      <h1>{title}</h1>
      {!PRESENCE_ENDPOINT ? (
        <p className="form-error" role="alert">
          Falta a URL do Apps Script de presença em PRESENCE_ENDPOINT
          (src/content.js).
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="organizer-login">
          <label htmlFor="organizer-key">Senha da organização</label>
          <input
            id="organizer-key"
            type="password"
            autoComplete="off"
            required
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          {shown && (
            <p className="form-error" role="alert">
              {shown}
            </p>
          )}
          <button className="form-submit" type="submit" disabled={busy}>
            {busy ? 'Conferindo…' : action} <span aria-hidden="true">→</span>
          </button>
        </form>
      )}
    </section>
  );
}
