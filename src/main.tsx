import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './ui/styles.css';
import { startPwa } from './pwa';

startPwa();

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
