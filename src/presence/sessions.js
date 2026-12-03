import { CANONICAL_URL, EVENT_DAY, program } from '../content.js';

// Mesma janela do Apps Script (ABRE_ANTES / FECHA_DEPOIS em Code.gs). Aqui ela
// só serve para mostrar o horário; quem decide se aceita é o script.
export const OPENS_BEFORE_MIN = 30;
export const CLOSES_AFTER_MIN = 60;

// Apresentações com inscrição, cada uma com o seu QR Code de presença.
export const sessions = program
  .filter((item) => item.checkin)
  .map((item) => ({
    id: item.checkin,
    start: item.start,
    end: item.end,
    title: item.title,
    detail: item.detail,
    label: item.detail ? `${item.title} - ${item.detail}` : item.title,
  }));

export function findSession(id) {
  return sessions.find((session) => session.id === id);
}

// Endereço gravado no QR Code do projetor, com o código do giro atual. Usa o
// domínio oficial quando houver, para não depender de onde o projetor abriu.
export function checkinUrl(id, token) {
  const base = CANONICAL_URL || `${window.location.origin}/`;
  const params = new URLSearchParams({ a: id, t: token });
  return new URL(`presenca?${params}`, base).href;
}

// Apresentação em andamento (ou a próxima) para abrir o projetor nela.
export function currentSession(now = Date.now()) {
  const at = (hhmm) => new Date(`${EVENT_DAY}T${hhmm}:00-03:00`).getTime();
  return (
    sessions.find((session) => now < at(session.end)) ||
    sessions[sessions.length - 1]
  );
}

// "HH:MM" deslocado em minutos, no dia do evento (horário de Brasília).
export function shiftTime(hhmm, minutes) {
  const date = new Date(`${EVENT_DAY}T${hhmm}:00-03:00`);
  date.setMinutes(date.getMinutes() + minutes);
  return date.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  });
}
