import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

const ParticleLab = lazy(() => import('./lab/ParticleLab').then((m) => ({ default: m.ParticleLab })));
const ShipLab = lazy(() => import('./lab/ShipLab').then((m) => ({ default: m.ShipLab })));
const StationLab = lazy(() => import('./lab/StationLab').then((m) => ({ default: m.StationLab })));
const UILab = lazy(() => import('./uilab/UILab').then((m) => ({ default: m.UILab })));

const params = new URLSearchParams(window.location.search);
const isParticleLab = params.get('lab') === '1';
const isShipLab = params.get('shiplab') === '1';
const isStationLab = params.get('stationlab') === '1';
const isUILab = params.get('uilab') === '1';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isUILab ? (
      <Suspense fallback={null}>
        <UILab />
      </Suspense>
    ) : isStationLab ? (
      <Suspense fallback={null}>
        <StationLab />
      </Suspense>
    ) : isShipLab ? (
      <Suspense fallback={null}>
        <ShipLab />
      </Suspense>
    ) : isParticleLab ? (
      <Suspense fallback={null}>
        <ParticleLab />
      </Suspense>
    ) : (
      <App />
    )}
  </React.StrictMode>
);
