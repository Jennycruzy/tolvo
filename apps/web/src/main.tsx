import '@fontsource-variable/archivo/wdth.css';
import '@fontsource-variable/martian-mono/index.css';
import './style.css';
import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { App } from './App.tsx';

const root = document.getElementById('root')!;
const app = <StrictMode><App /></StrictMode>;
// The home page arrives already written, so it can be read before (or without) any script.
if (root.firstElementChild && location.pathname === '/') hydrateRoot(root, app);
else createRoot(root).render(app);
