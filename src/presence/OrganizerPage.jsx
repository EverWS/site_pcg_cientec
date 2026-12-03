import { useEffect, useState } from 'react';
import { callPresence } from './api.js';
import OrganizerLogin, {
  LOGIN_ERRORS,
  useOrganizerKey,
} from './OrganizerLogin.jsx';
import PresenceLayout from './PresenceLayout.jsx';
import {
  countBySession,
  downloadSpreadsheet,
  groupParticipants,
} from './spreadsheet.js';

const updatedAt = new Intl.DateTimeFormat('pt-BR', {
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

// Página da organização (/organizacao): presentes por apresentação e download
// da planilha .xlsx (protegido pela senha CHAVE_ORGANIZACAO do script).
export default function OrganizerPage() {
  const [key, login, logout, keyError] = useOrganizerKey();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function fetchRecords(value) {
    setLoading(true);
    const response = await callPresence({ action: 'export', key: value });
    setLoading(false);
    if (!response.ok) return response.error || 'default';
    setData(response);
    setError('');
    return '';
  }

  // Senha já digitada nesta aba (por exemplo, no /projetor): carrega direto.
  useEffect(() => {
    if (key && !data) {
      fetchRecords(key).then((code) => code && logout(code));
    }
  }, [key]);

  async function checkKey(value) {
    const code = await fetchRecords(value);
    if (code) return LOGIN_ERRORS[code] || LOGIN_ERRORS.default;
    login(value);
    return '';
  }

  async function refresh() {
    const code = await fetchRecords(key);
    if (code === 'forbidden') logout(code);
    else if (code) setError(LOGIN_ERRORS.default);
  }

  async function download() {
    try {
      await downloadSpreadsheet(data.records, data.generatedAt);
    } catch {
      setError('Não foi possível gerar a planilha. Tente de novo.');
    }
  }

  if (!key || !data) {
    return (
      <PresenceLayout title="Organização">
        {key && loading ? (
          <section className="presence-card">
            <p className="presence-lead" role="status">
              Buscando presenças…
            </p>
          </section>
        ) : (
          <OrganizerLogin
            title="Planilha de presenças."
            action="Ver presenças"
            onSubmit={checkKey}
            error={keyError}
          />
        )}
      </PresenceLayout>
    );
  }

  const people = groupParticipants(data.records);
  const counts = countBySession(people);

  return (
    <PresenceLayout title="Organização" wide>
      <section className="presence-card organizer-panel">
        <span className="eyebrow">Organização</span>
        <h1>Planilha de presenças.</h1>
        <p className="presence-lead">
          {people.length}{' '}
          {people.length === 1 ? 'participante' : 'participantes'} ·{' '}
          {people.filter((person) => person.all).length} em todas as
          apresentações · atualizado às{' '}
          {updatedAt.format(new Date(data.generatedAt))}
        </p>
        <div className="organizer-actions">
          <button className="form-submit" onClick={download}>
            Baixar planilha (.xlsx) <span aria-hidden="true">↓</span>
          </button>
          <button className="text-button" onClick={refresh} disabled={loading}>
            {loading ? 'Atualizando…' : 'Atualizar'}
          </button>
          <a className="text-button" href="/projetor">
            QR Code no projetor
          </a>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <table className="organizer-table">
          <thead>
            <tr>
              <th scope="col">Horário</th>
              <th scope="col">Apresentação</th>
              <th scope="col">Presentes</th>
            </tr>
          </thead>
          <tbody>
            {counts.map((session) => (
              <tr key={session.id}>
                <td>{session.start}</td>
                <td>{session.label}</td>
                <td>{session.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </PresenceLayout>
  );
}
