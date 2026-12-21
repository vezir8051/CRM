import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from './App';
import './index.css';

// Test-Notizen nur in der Demo; ohne VITE_NOTIZEN=1 ist der Code nicht im Build
const Notizen = import.meta.env.VITE_NOTIZEN === '1' ? lazy(() => import('@/components/Notizen')) : null;

const qc = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <App />
        {Notizen && (
          <Suspense>
            <Notizen />
          </Suspense>
        )}
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
