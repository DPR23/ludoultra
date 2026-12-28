import '@fontsource-variable/baloo-2';
import '@fontsource-variable/figtree';
import './styles/index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { ErrorBoundary } from './app/ErrorBoundary';
import { preloadScreens, router } from './app/router';

createRoot(document.getElementById('root')!).render(
  <StrictMode><ErrorBoundary><RouterProvider router={router} /></ErrorBoundary></StrictMode>,
);
preloadScreens();

// Development only: lets screenshot scripts put the app into any state. Removed from production builds.
if (import.meta.env.DEV) {
  void Promise.all([import('./match/store'), import('./profile/store'), import('./net/online')]).then(([m, p, o]) => {
    Object.assign(window, { __ludo: { useMatch: m.useMatch, useProfile: p.useProfile, useOnline: o.useOnline, router } });
  });
}
