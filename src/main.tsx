import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { env } from './app/env';
import { EnvError } from './app/EnvError';
import { createAppRouter } from './app/router';
import './styles/tokens.css';
import './styles/global.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {env.missing.length > 0 ? <EnvError missing={env.missing} /> : <RouterProvider router={createAppRouter()} useTransitions={false} />}
  </StrictMode>,
);
