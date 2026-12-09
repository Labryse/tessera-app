import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/hanken-grotesk';
import '@fontsource/press-start-2p/400.css';
import '@fontsource/caveat/400.css';
import '@fontsource/caveat/600.css';
import '@fontsource/caveat/700.css';
import '@fontsource/poiret-one/400.css';
import '@fontsource/vt323/400.css';
import './styles/tokens.css';
import './styles/app.css';
import './styles/layout.css';
import './styles/layers.css';
import './styles/detail.css';
import './styles/retro.css';
import './styles/big.css';
import './styles/themes.css';
import './styles/features.css';
import './styles/showcase.css';
import './styles/studio.css';
import './styles/discover.css';
import './styles/special.css';
import './styles/special-aero.css';
import './styles/special-phosphor.css';
import './styles/special-controls.css';
import App from './App';
import { installErrorCatch } from './lib/errors';

installErrorCatch();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
