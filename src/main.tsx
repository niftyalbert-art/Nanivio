import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './components/chat/ChatView.css';
import './styles/app-theme.css';
import './styles/reference-depth.css';
import './styles/nanivio-aurora.css';
import './styles/nanivio-neon.css';
import './styles/nanivio-reference-theme.css';
import './styles/nanivio-premium.css';
import './i18n';
import { installStaleChunkReload } from './lib/staleChunkReload';

installStaleChunkReload();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
