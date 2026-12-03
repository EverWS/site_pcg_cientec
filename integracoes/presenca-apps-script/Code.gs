/**
 * Confirmação de presença por QR Code da 1ª Mostra de Projetos CIENTEC - UFSC.
 *
 * Este script fica VINCULADO a uma planilha do Google (Extensões → Apps
 * Script) na conta ufsc.cientec@gmail.com e é publicado como "App da Web"
 * (Executar como: Eu; Quem pode acessar: Qualquer pessoa).
 * Passo a passo em README.md, nesta mesma pasta.
 *
 * Como só quem está na sala consegue marcar presença:
 *   1. O QR Code só existe no projetor (/projetor do site, com a senha). Ele
 *      traz um código que muda a cada GIRO_SEGUNDOS; uma foto encaminhada
 *      para fora da sala deixa de valer em menos de um minuto.
 *   2. Ao abrir o link do QR Code, o celular troca esse código por um "passe"
 *      assinado, válido por PASSE_MINUTOS, ligado ao aparelho. Assim dá tempo
 *      de preencher o formulário com calma.
 *   3. Cada aparelho confirma UMA pessoa por apresentação: quem está na sala
 *      não consegue marcar a presença de colegas pelo próprio celular.
 *   4. Fora do horário da apresentação, nenhum código é aceito.
 *
 * Ações recebidas por POST (corpo JSON, Content-Type text/plain):
 *   { action: 'token', key, session }      → código atual do QR (projetor)
 *   { action: 'open', session, token, device } → passe para o formulário
 *   { action: 'checkin', session, pass, device, registration, name, email }
 *   { action: 'export', key }               → registros para a planilha
 *
 * Propriedades do script (Configurações do projeto → Propriedades do script):
 *   CHAVE_ORGANIZACAO  senha das páginas /projetor e /organizacao (obrigatória)
 *   JANELA_LIVRE       "sim" ignora o horário da apresentação (testes ou
 *                      atrasos). O QR Code do projetor continua obrigatório.
 *   SEGREDO_QR         criado sozinho no primeiro uso. Não compartilhe; se
 *                      apagar, os QR Codes abertos no projetor se renovam.
 */

// Apresentações com inscrição. Os ids são os mesmos do campo `checkin` em
// src/content.js do site; os horários são de Brasília (-03:00).
const SESSOES = {
  'tcc-hideki': ['09:00', '10:00', 'Apresentação de TCC - Hideki Nishijima'],
  'tcc-felipe': ['10:00', '11:00', 'Apresentação de TCC - Felipe Schneider Herrmann'],
  'tcc-victor': ['11:00', '12:00', 'Apresentação de TCC - Victor Medeiros Bitencourt'],
  gape: ['13:30', '13:45', 'Apresentação do GAPE'],
  etech: ['13:45', '14:00', 'Apresentação da ETECH'],
  secarte: ['14:00', '14:15', 'Apresentação do Projeto SECARTE'],
  'conhecer-integrar': ['14:15', '15:15', 'Projeto Conhecer e Integrar'],
  'extensao-everton': ['15:15', '15:35', 'Extensão do TCC - Everton Wesley da Silva'],
  'agentes-artigos': ['15:35', '15:55', 'Projeto Agentes para Escrita de Artigos'],
  'extensao-henrique': ['15:55', '16:15', 'Extensão do TCC - Henrique Gomes Inácio'],
  'relacionar-promover': ['16:15', '17:30', 'Projeto Relacionar e Promover'],
  egressos: ['17:30', '18:30', 'Roda de conversa com egressos'],
};
const DIA = '2026-12-03';

// O QR Code do projetor é aceito de ABRE_ANTES minutos antes do início até
// FECHA_DEPOIS minutos depois do fim da apresentação.
const ABRE_ANTES = 30;
const FECHA_DEPOIS = 60;

// O código do QR muda a cada GIRO_SEGUNDOS e vale pelo giro atual e pelo
// anterior (no máximo 2 × GIRO_SEGUNDOS depois de aparecer na tela).
const GIRO_SEGUNDOS = 30;
const PASSE_MINUTOS = 15;

const ABA = 'Registros';
const CABECALHO = [
  'Data/hora',
  'Apresentação (id)',
  'Apresentação',
  'Matrícula',
  'Nome completo',
  'E-mail',
  'Participante (chave)',
  'Aparelho',
];

const LIMITE_POR_EMAIL = 40; // confirmações por e-mail por hora
const LIMITE_CHAVE_ERRADA = 20; // tentativas de senha erradas por hora
const UMA_HORA = 60 * 60;

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MATRICULA_VALIDA = /^\d{5,12}$/;
const APARELHO_VALIDO = /^[A-Za-z0-9-]{16,64}$/;

function doPost(e) {
  try {
    const dados = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    switch (dados.action) {
      case 'token':
        return resposta(gerarCodigo(dados));
      case 'open':
        return resposta(abrir(dados));
      case 'checkin':
        return resposta(registrarPresenca(dados));
      case 'export':
        return resposta(exportar(dados));
      default:
        return resposta({ ok: false, error: 'invalid' });
    }
  } catch (erro) {
    console.error(erro);
    return resposta({ ok: false, error: 'server' });
  }
}

// Projetor: devolve o código do giro atual e quanto falta para o próximo.
function gerarCodigo(dados) {
  const negado = conferirChave(dados.key);
  if (negado) return negado;
  const id = String(dados.session || '');
  const sessao = SESSOES[id];
  if (!sessao) return { ok: false, error: 'unknown_session' };
  const agora = Date.now();
  const giro = Math.floor(agora / (GIRO_SEGUNDOS * 1000));
  return {
    ok: true,
    token: codigoDoGiro(id, giro),
    rotatesIn: (giro + 1) * GIRO_SEGUNDOS * 1000 - agora,
    window: situacaoDaJanela(sessao),
  };
}

// Celular: troca o código lido no QR por um passe para enviar o formulário.
function abrir(dados) {
  const id = String(dados.session || '');
  const sessao = SESSOES[id];
  if (!sessao) return { ok: false, error: 'unknown_session' };
  const aparelho = String(dados.device || '');
  if (!APARELHO_VALIDO.test(aparelho)) return { ok: false, error: 'invalid' };

  const situacao = situacaoDaJanela(sessao);
  if (situacao !== 'aberta') return { ok: false, error: situacao };

  const giro = Math.floor(Date.now() / (GIRO_SEGUNDOS * 1000));
  const token = String(dados.token || '');
  if (token !== codigoDoGiro(id, giro) && token !== codigoDoGiro(id, giro - 1)) {
    return { ok: false, error: 'expired' };
  }

  const emitido = Date.now();
  return {
    ok: true,
    pass: emitido + '.' + assinar(['passe', id, emitido, aparelho].join(':')),
    expiresAt: emitido + PASSE_MINUTOS * 60000,
    title: sessao[2],
  };
}

function registrarPresenca(dados) {
  const id = String(dados.session || '');
  const sessao = SESSOES[id];
  if (!sessao) return { ok: false, error: 'unknown_session' };
  const aparelho = String(dados.device || '');
  if (!passeValido(id, String(dados.pass || ''), aparelho)) {
    return { ok: false, error: 'expired' };
  }

  // Campo-isca: preenchido só por robôs. Finge sucesso sem gravar.
  if (dados.website) return { ok: true, title: sessao[2] };

  const matricula = limpar(dados.registration, 12).replace(/\D/g, '');
  const nome = limpar(dados.name, 120).replace(/\s+/g, ' ');
  const email = limpar(dados.email, 254).toLowerCase();
  if (
    nome.length < 5 ||
    nome.indexOf(' ') < 0 ||
    !EMAIL_VALIDO.test(email) ||
    (matricula && !MATRICULA_VALIDA.test(matricula))
  ) {
    return { ok: false, error: 'invalid' };
  }

  if (!contar('email:' + email, LIMITE_POR_EMAIL)) {
    return { ok: false, error: 'rate_limited' };
  }

  const chave = matricula || email;
  const trava = LockService.getScriptLock();
  trava.waitLock(20000);
  try {
    const aba = abaRegistros();
    const total = aba.getLastRow() - 1;
    if (total > 0) {
      const linhas = aba.getRange(2, 2, total, 7).getValues();
      for (let i = 0; i < total; i++) {
        if (linhas[i][0] !== id) continue;
        const chaveDaLinha = String(linhas[i][5]);
        if (chaveDaLinha === chave) {
          return { ok: true, duplicate: true, title: sessao[2] };
        }
        if (String(linhas[i][6]) === aparelho) {
          return { ok: false, error: 'device_used' };
        }
      }
    }
    // Apóstrofo: o Sheets guarda matrícula e chave como texto (sem perder
    // zeros à esquerda nem virar número).
    aba.appendRow([
      new Date(),
      id,
      sessao[2],
      matricula ? "'" + matricula : '',
      nome,
      email,
      "'" + chave,
      aparelho,
    ]);
  } finally {
    trava.releaseLock();
  }
  return { ok: true, duplicate: false, title: sessao[2] };
}

function exportar(dados) {
  const negado = conferirChave(dados.key);
  if (negado) return negado;
  const aba = abaRegistros();
  const total = aba.getLastRow() - 1;
  const linhas = total > 0 ? aba.getRange(2, 1, total, 6).getValues() : [];
  return {
    ok: true,
    generatedAt: new Date().toISOString(),
    records: linhas.map(function (l) {
      return {
        at: l[0] instanceof Date ? l[0].toISOString() : String(l[0]),
        session: String(l[1]),
        registration: String(l[3]),
        name: String(l[4]),
        email: String(l[5]),
      };
    }),
  };
}

// null se a senha confere; senão, o erro a devolver.
function conferirChave(chave) {
  const certa = PropertiesService.getScriptProperties().getProperty(
    'CHAVE_ORGANIZACAO',
  );
  if (!contar('chave-errada', LIMITE_CHAVE_ERRADA, true)) {
    return { ok: false, error: 'rate_limited' };
  }
  if (!certa || String(chave || '') !== certa) {
    contar('chave-errada', LIMITE_CHAVE_ERRADA);
    return { ok: false, error: 'forbidden' };
  }
  return null;
}

function passeValido(id, passe, aparelho) {
  const partes = passe.split('.');
  const emitido = Number(partes[0]);
  if (partes.length !== 2 || !emitido) return false;
  if (Date.now() - emitido > PASSE_MINUTOS * 60000) return false;
  return partes[1] === assinar(['passe', id, emitido, aparelho].join(':'));
}

function codigoDoGiro(id, giro) {
  return assinar('qr:' + id + ':' + giro).slice(0, 12);
}

// Assinatura HMAC-SHA256 com o segredo do script, em base64 para URL.
function assinar(texto) {
  return Utilities.base64EncodeWebSafe(
    Utilities.computeHmacSha256Signature(texto, segredo()),
  ).replace(/=+$/, '');
}

function segredo() {
  const props = PropertiesService.getScriptProperties();
  let valor = props.getProperty('SEGREDO_QR');
  if (valor) return valor;
  const trava = LockService.getScriptLock();
  trava.waitLock(10000);
  try {
    valor = props.getProperty('SEGREDO_QR');
    if (!valor) {
      valor = Utilities.getUuid() + Utilities.getUuid();
      props.setProperty('SEGREDO_QR', valor);
    }
    return valor;
  } finally {
    trava.releaseLock();
  }
}

// 'aberta', 'not_open' (cedo demais) ou 'closed' (tarde demais).
function situacaoDaJanela(sessao) {
  const livre = PropertiesService.getScriptProperties().getProperty('JANELA_LIVRE');
  if (livre === 'sim') return 'aberta';
  const agora = Date.now();
  const abre = horario(sessao[0]) - ABRE_ANTES * 60000;
  const fecha = horario(sessao[1]) + FECHA_DEPOIS * 60000;
  if (agora < abre) return 'not_open';
  if (agora > fecha) return 'closed';
  return 'aberta';
}

function horario(hhmm) {
  return new Date(DIA + 'T' + hhmm + ':00-03:00').getTime();
}

function abaRegistros() {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  let aba = planilha.getSheetByName(ABA);
  if (!aba) {
    aba = planilha.insertSheet(ABA);
    aba.appendRow(CABECALHO);
    aba.setFrozenRows(1);
    aba.getRange(1, 1, 1, CABECALHO.length).setFontWeight('bold');
  }
  return aba;
}

// Remove caracteres de controle e corta no tamanho máximo.
function limpar(valor, max) {
  return String(valor == null ? '' : valor)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, max);
}

// Contador por hora no cache do script. Com `soConsultar`, só verifica.
function contar(nome, limite, soConsultar) {
  const cache = CacheService.getScriptCache();
  const atual = Number(cache.get(nome) || 0);
  if (atual >= limite) return false;
  if (!soConsultar) cache.put(nome, String(atual + 1), UMA_HORA);
  return true;
}

function resposta(objeto) {
  return ContentService.createTextOutput(JSON.stringify(objeto)).setMimeType(
    ContentService.MimeType.JSON,
  );
}
