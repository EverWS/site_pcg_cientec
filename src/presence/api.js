import { PRESENCE_ENDPOINT } from '../content.js';

const RETRIES = 3;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Envia uma ação ao Apps Script de presença. Na hora da apresentação muita
// gente lê o QR Code junto e o Google pode recusar alguns pedidos: falhas de
// rede ou do servidor são repetidas algumas vezes, com espera crescente.
export async function callPresence(payload) {
  let lastError = 'default';
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    if (attempt > 0) await wait(700 * 2 ** attempt + Math.random() * 500);
    try {
      // text/plain evita a pré-verificação CORS, que o Apps Script não atende.
      const response = await fetch(PRESENCE_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
      const result = await response.json();
      if (result.ok || result.error !== 'server') return result;
      lastError = 'server';
    } catch {
      lastError = 'network';
    }
  }
  return { ok: false, error: lastError };
}
