import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { FeedbackToaster } from '@imake/ui';
import '@imake/ui/styles.css';
import '@xyflow/react/dist/style.css';
import { App } from './app.js';

const queryClient = new QueryClient();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
        <FeedbackToaster />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
