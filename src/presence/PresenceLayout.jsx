import { useEffect } from 'react';
import { EVENT_NAME } from '../content.js';
import './presence.css';

// Moldura comum das páginas de presença e da organização.
export default function PresenceLayout({ title, wide = false, children }) {
  useEffect(() => {
    document.title = `${title} · ${EVENT_NAME}`;
  }, [title]);

  return (
    <div className={`presence-page ${wide ? 'is-wide' : ''}`}>
      <header className="presence-header">
        <a
          className="brand"
          href="/"
          aria-label={`${EVENT_NAME}, página inicial`}
        >
          <span className="brand-mark">
            <img src="/assets/logo-cientec.png" alt="" />
          </span>
          <span className="brand-copy">
            <strong>CIENTEC</strong>
            <small>1ª Mostra de Projetos · UFSC</small>
          </span>
        </a>
      </header>
      <main className="presence-main">{children}</main>
    </div>
  );
}
