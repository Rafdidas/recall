import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { setupTheme } from './lib/theme';
import { blockReload } from './lib/blockReload';
import './index.css';

const violations: string[] = [];
const listeners = new Set<() => void>();
document.addEventListener('securitypolicyviolation', event => {
  violations.push(event.violatedDirective);
  listeners.forEach(listener => listener());
});
setupTheme();
if (import.meta.env.PROD) blockReload();
createRoot(document.getElementById('root')!).render(
  <React.StrictMode><App violations={violations} listeners={listeners} /></React.StrictMode>,
);
