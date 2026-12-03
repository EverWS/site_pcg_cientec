import { sessions } from './sessions.js';

const PRESENT = 'Presente';

const brazilTime = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

// Junta os registros por participante. A chave é a matrícula; quem confirmou
// uma vez sem matrícula é ligado à matrícula pelo e-mail, quando possível.
export function groupParticipants(records) {
  const registrationByEmail = new Map();
  for (const record of records) {
    if (record.registration) {
      registrationByEmail.set(record.email, record.registration);
    }
  }

  const people = new Map();
  const ordered = [...records].sort((a, b) => a.at.localeCompare(b.at));
  for (const record of ordered) {
    const registration =
      record.registration || registrationByEmail.get(record.email) || '';
    const key = registration || record.email;
    const person = people.get(key) || { sessions: new Set() };
    person.registration = registration;
    person.name = record.name; // fica o nome mais recente
    person.email = record.email;
    person.sessions.add(record.session);
    people.set(key, person);
  }

  const known = new Set(sessions.map((session) => session.id));
  return [...people.values()]
    .map((person) => {
      const attended = [...person.sessions].filter((id) => known.has(id));
      return {
        ...person,
        total: attended.length,
        all: attended.length === sessions.length,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

// Quantas pessoas confirmaram presença em cada apresentação.
export function countBySession(people) {
  return sessions.map((session) => ({
    ...session,
    count: people.filter((person) => person.sessions.has(session.id)).length,
  }));
}

const header = (value) => ({ value, fontWeight: 'bold', wrap: true });

// Monta a planilha .xlsx com três abas:
//   Presença  — uma linha por participante, uma coluna por apresentação e a
//               coluna "Todas as apresentações" (presente em todas).
//   Resumo    — total de presentes por apresentação.
//   Registros — cada leitura de QR Code, com data e hora.
export function buildSpreadsheet(records, generatedAt) {
  const people = groupParticipants(records);

  const presence = [
    [
      header('Matrícula'),
      header('Nome completo'),
      header('E-mail'),
      ...sessions.map((session) =>
        header(`${session.start} · ${session.label}`),
      ),
      header('Total de presenças'),
      header('Todas as apresentações'),
    ],
    ...people.map((person) => [
      { value: person.registration || null, type: String, format: '@' },
      { value: person.name, type: String },
      { value: person.email, type: String },
      ...sessions.map((session) => ({
        value: person.sessions.has(session.id) ? PRESENT : null,
        type: String,
      })),
      { value: person.total, type: Number },
      {
        value: person.all ? PRESENT : null,
        type: String,
        fontWeight: person.all ? 'bold' : undefined,
      },
    ]),
  ];

  const summary = [
    [header('Horário'), header('Apresentação'), header('Presentes')],
    ...countBySession(people).map((session) => [
      { value: `${session.start}–${session.end}`, type: String },
      { value: session.label, type: String },
      { value: session.count, type: Number },
    ]),
    [
      { value: null },
      { value: 'Presentes em todas as apresentações', type: String },
      { value: people.filter((person) => person.all).length, type: Number },
    ],
  ];

  const labels = new Map(sessions.map((session) => [session.id, session]));
  const log = [
    [
      header('Data/hora'),
      header('Apresentação'),
      header('Matrícula'),
      header('Nome completo'),
      header('E-mail'),
    ],
    ...[...records]
      .sort((a, b) => a.at.localeCompare(b.at))
      .map((record) => {
        const session = labels.get(record.session);
        return [
          { value: brazilTime.format(new Date(record.at)), type: String },
          {
            value: session
              ? `${session.start} · ${session.label}`
              : record.session,
            type: String,
          },
          { value: record.registration || null, type: String, format: '@' },
          { value: record.name, type: String },
          { value: record.email, type: String },
        ];
      }),
  ];

  const stamp = brazilTime
    .format(new Date(generatedAt))
    .replace(/\//g, '-')
    .replace(/,?\s+/g, '_')
    .replace(':', 'h');

  return {
    fileName: `presencas-mostra-cientec_${stamp}.xlsx`,
    sheets: [
      {
        sheet: 'Presença',
        data: presence,
        columns: [
          { width: 14 },
          { width: 34 },
          { width: 32 },
          ...sessions.map(() => ({ width: 18 })),
          { width: 12 },
          { width: 16 },
        ],
        stickyRowsCount: 1,
        stickyColumnsCount: 2,
      },
      {
        sheet: 'Resumo',
        data: summary,
        columns: [{ width: 14 }, { width: 52 }, { width: 12 }],
        stickyRowsCount: 1,
      },
      {
        sheet: 'Registros',
        data: log,
        columns: [
          { width: 18 },
          { width: 52 },
          { width: 14 },
          { width: 34 },
          { width: 32 },
        ],
        stickyRowsCount: 1,
      },
    ],
  };
}

// Gera a planilha no navegador e abre o "Salvar como".
export async function downloadSpreadsheet(records, generatedAt) {
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  const { sheets, fileName } = buildSpreadsheet(records, generatedAt);
  await writeExcelFile(sheets).toFile(fileName);
}
