// Leitura e gravação no navegador que nunca quebram a página: em aba anônima
// ou com armazenamento bloqueado, o acesso pode lançar erro.
export function readJson(storage, key) {
  try {
    return JSON.parse(window[storage].getItem(key));
  } catch {
    return null;
  }
}

export function writeJson(storage, key, value) {
  try {
    if (value == null) window[storage].removeItem(key);
    else window[storage].setItem(key, JSON.stringify(value));
  } catch {
    // Sem armazenamento: segue só com a memória da página.
  }
}

let memoryDevice = null;

// Identificador aleatório deste aparelho (não identifica a pessoa). O script
// aceita uma só pessoa por aparelho em cada apresentação.
export function deviceId() {
  const key = 'mostra-cientec:aparelho';
  const saved = readJson('localStorage', key);
  if (typeof saved === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(saved)) {
    return saved;
  }
  memoryDevice ||= crypto.randomUUID();
  writeJson('localStorage', key, memoryDevice);
  return memoryDevice;
}
