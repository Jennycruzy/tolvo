import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { Landing } from './pages/Landing.tsx';

/** The home page as plain HTML, written into the page at build time. */
export const home = () => renderToString(<StrictMode><Landing /></StrictMode>);
