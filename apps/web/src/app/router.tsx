import { lazy, useState, type ComponentType } from 'react';
import { createBrowserRouter, createMemoryRouter, type RouteObject } from 'react-router';
import Game from '../screens/Game';
import Home from '../screens/Home';
import ModeSelect from '../screens/ModeSelect';
import SetupLocal from '../screens/SetupLocal';
import SetupSolo from '../screens/SetupSolo';
import { RouteCrash } from './ErrorBoundary';
import { Shell } from './Shell';

type Module = { default: ComponentType };
const loaders: (() => Promise<void>)[] = [];

/** Loaded on demand, but rendered without a loading flash once the code is here (see preloadScreens). */
function screen(load: () => Promise<Module>): ComponentType {
  let ready: ComponentType | null = null;
  const fetch = () => load().then((m) => { ready = m.default; return m; });
  const Later = lazy(fetch);
  loaders.push(() => fetch().then(() => undefined, () => undefined));
  return function LazyScreen() {
    const [Screen] = useState<ComponentType>(() => ready ?? Later);
    return <Screen />;
  };
}

// The way into a match is in the first download; everything beside it follows when the browser is idle.
const Online = screen(() => import('../screens/Online'));
const Room = screen(() => import('../screens/Room'));
const Result = screen(() => import('../screens/Result'));
const Profile = screen(() => import('../screens/Profile'));
const Shop = screen(() => import('../screens/Shop'));
const Rewards = screen(() => import('../screens/Rewards'));
const Leaderboard = screen(() => import('../screens/Leaderboard'));
const Settings = screen(() => import('../screens/Settings'));
const HowToPlay = screen(() => import('../screens/HowToPlay'));
const NotFound = screen(() => import('../screens/NotFound'));
const Gallery = import.meta.env.DEV ? lazy(() => import('../screens/dev/Gallery')) : null;

export const routes: RouteObject[] = [{
  element: <Shell />,
  errorElement: <RouteCrash />,
  children: [
    { path: '/', element: <Home /> },
    { path: '/play', element: <ModeSelect /> },
    { path: '/play/solo', element: <SetupSolo /> },
    { path: '/play/local', element: <SetupLocal /> },
    { path: '/online', element: <Online /> },
    { path: '/room/:code', element: <Room /> },
    { path: '/match', element: <Game /> },
    { path: '/result', element: <Result /> },
    { path: '/profile', element: <Profile /> },
    { path: '/shop', element: <Shop /> },
    { path: '/rewards', element: <Rewards /> },
    { path: '/leaderboard', element: <Leaderboard /> },
    { path: '/settings', element: <Settings /> },
    { path: '/how-to-play', element: <HowToPlay /> },
    ...(Gallery ? [{ path: '/dev/gallery', element: <Gallery /> }] : []),
    { path: '*', element: <NotFound /> },
  ],
}];

/** The standalone build runs from a file or a sandboxed frame, where there is no usable address bar. */
export const router = __STANDALONE__ ? createMemoryRouter(routes) : createBrowserRouter(routes);

export function preloadScreens(): void {
  const run = () => { for (const load of loaders) void load(); };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 4000 });
  else setTimeout(run, 1500);
}
