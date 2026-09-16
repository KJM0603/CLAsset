import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import App from '@/app/App';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { LearningStatusProvider } from '@/features/learning/LearningStatusProvider';
import '@/styles/globals.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <LearningStatusProvider>
          <App />
        </LearningStatusProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
