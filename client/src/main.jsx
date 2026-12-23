import '@fontsource/teko/latin-500.css';
import '@fontsource/teko/latin-600.css';
import '@fontsource/hind/latin-400.css';
import '@fontsource/hind/latin-600.css';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { setUpOffline } from './lib/offline.js';

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
setUpOffline();
