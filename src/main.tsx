// 앱의 테마와 루트 화면을 시작한다.
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { setupTheme } from './lib/theme';
import { blockReload } from './lib/blockReload';
import './index.css';

setupTheme();
if (import.meta.env.PROD) blockReload();
createRoot(document.getElementById('root')!).render(
  <React.StrictMode><App /></React.StrictMode>,
);
