import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { CANONICAL_URL } from './content.js';
import './styles.css';

// Endereço de produção do Cloudflare Pages. Quem abri-lo é levado ao domínio
// oficial, no mesmo caminho. As prévias (<id>.site-pcg-cientec.pages.dev)
// continuam abrindo.
const PAGES_HOST = 'site-pcg-cientec.pages.dev';

// Páginas fora da página principal, carregadas só quando abertas.
const routes = {
  '/presenca': lazy(() => import('./presence/CheckInPage.jsx')),
  '/organizacao': lazy(() => import('./presence/OrganizerPage.jsx')),
  '/projetor': lazy(() => import('./presence/ProjectorPage.jsx')),
};

const { hostname, pathname, search } = window.location;

if (CANONICAL_URL && hostname === PAGES_HOST) {
  window.location.replace(new URL(pathname + search, CANONICAL_URL).href);
} else {
  const Page = routes[pathname.replace(/\/+$/, '')] || App;
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <Suspense fallback={null}>
        <Page />
      </Suspense>
    </StrictMode>,
  );
}
