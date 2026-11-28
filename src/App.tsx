import React, { useEffect, useRef, useState } from 'react';
import { fuiAudio } from './core/audio/fuiAudio';
import { UniverseEngine } from './core/engine/UniverseEngine';
import { SpatialLabelData } from './data/types';
import { useUniverseStore } from './store/useUniverseStore';
import { ActiveRouteRibbon } from './ui/ActiveRouteRibbon';
import { AiSettingsFragment } from './ui/AiSettingsFragment';
import { BackupModal } from './ui/BackupModal';
import { BlackHoleFragment } from './ui/BlackHoleFragment';
import { CelestialAtelierFragment } from './ui/CelestialAtelierFragment';
import { CometDock } from './ui/CometDock';
import { ContextIndexFragment } from './ui/ContextIndexFragment';
import { GravityCompass } from './ui/GravityCompass';
import { HudOverlay } from './ui/HudOverlay';
import { ObservationMoment } from './ui/ObservationMoment';
import { ObservatoryFragment } from './ui/ObservatoryFragment';
import { ONBOARDING_STORAGE_KEY, OnboardingCallout } from './ui/OnboardingCallout';
import { RemoteWaypointsOverlay } from './ui/RemoteWaypointsOverlay';
import { SatelliteActionBar } from './ui/SatelliteActionBar';
import { SearchModal } from './ui/SearchModal';
import { SpatialLabels } from './ui/SpatialLabels';
import { TaskEditorFragment } from './ui/TaskEditorFragment';

export const App: React.FC = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<UniverseEngine | null>(null);
  const [labels, setLabels] = useState<SpatialLabelData[]>([]);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [tutorialOpen, setTutorialOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem(ONBOARDING_STORAGE_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const [tutorialStepId, setTutorialStepId] = useState<string>('prologue');
  const [remoteWaypointsOpen, setRemoteWaypointsOpen] = useState(false);

  const hydrateFromDB = useUniverseStore((s) => s.hydrateFromDB);
  const checkPeriodicActivations = useUniverseStore((s) => s.checkPeriodicActivations);
  const activeSurface = useUniverseStore((s) => s.activeSurface);
  const openSurface = useUniverseStore((s) => s.openSurface);
  const closeSurface = useUniverseStore((s) => s.closeSurface);

  // Suppress automatic sidebar pop-up while onboarding tutorial is active
  useEffect(() => {
    engineRef.current?.setOnboardingActive(tutorialOpen);
  }, [tutorialOpen]);

  // Hydrate IndexedDB on startup & check periodic activations every 60s
  useEffect(() => {
    void hydrateFromDB();
    const unlockAudio = () => fuiAudio.unlock();
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio, { passive: true });
    const timer = setInterval(() => {
      checkPeriodicActivations();
    }, 60_000);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, [hydrateFromDB, checkPeriodicActivations]);

  // Global keyboard shortcuts routed through mutually-exclusive activeSurface state machine
  useEffect(() => {
    const isTypingTarget = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
    };

    let spaceDownAt = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab' && !isTypingTarget(e.target)) {
        e.preventDefault();
        const cur = useUniverseStore.getState().activeSurface;
        if (cur === 'context_index') closeSurface();
        else if (cur === 'none') openSurface('context_index');
        return;
      }
      if (e.key === 'Escape') {
        const st = useUniverseStore.getState();
        if (st.activeSurface !== 'none') {
          closeSurface();
          return;
        }
        if (engineRef.current?.isActivelyInTransit()) {
          engineRef.current.skipNavigation();
          return;
        }
        // Focused on a satellite or potential -> return smoothly to parent planet's idle view
        if (st.selection?.type === 'satellite') {
          const sat = st.tasks.find((t) => t.id === st.selection?.id);
          if (sat?.planetId) {
            st.selectEntity({ type: 'planet', id: sat.planetId }, true);
          }
          return;
        }
        if (st.selection?.type === 'potential') {
          const pot = st.suggestions.find((s) => s.id === st.selection?.id);
          if (pot?.targetPlanetId) {
            st.selectEntity({ type: 'planet', id: pot.targetPlanetId }, true);
          }
          return;
        }
        // Focused on a planet -> smoothly pull back to remote deep-space view (showing planet + distant stars)
        if (st.selection?.type === 'planet') {
          engineRef.current?.pullBackToRemoteView();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !isTypingTarget(e.target)) {
        e.preventDefault();
        useUniverseStore.getState().undoLast();
        return;
      }
      if (isTypingTarget(e.target)) return;
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        spaceDownAt = performance.now();
        const cur = useUniverseStore.getState().activeSurface;
        if (cur === 'compass') closeSurface();
        else openSurface('compass');
      } else if ((e.key === 'g' || e.key === 'G') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const cur = useUniverseStore.getState().activeSurface;
        if (cur === 'compass') closeSurface();
        else openSurface('compass');
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && spaceDownAt > 0) {
        const heldMs = performance.now() - spaceDownAt;
        spaceDownAt = 0;
        if (heldMs > 280 && useUniverseStore.getState().activeSurface === 'compass') {
          closeSurface();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [openSurface, closeSurface]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let lastLabelPush = 0;
    try {
      const engine = new UniverseEngine(container, (nextLabels) => {
        const now = performance.now();
        if (now - lastLabelPush >= 32) {
          lastLabelPush = now;
          setLabels(nextLabels);
        }
      });
      engineRef.current = engine;
      engine.setOnboardingActive(tutorialOpen);
    } catch (err) {
      setWebglError((err as Error).message || 'WebGL 初始化失败');
    }

    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  const hideCanvasChrome =
    activeSurface === 'atelier' || activeSurface === 'routes' || activeSurface === 'observatory';

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', background: '#050609' }}>
      <div ref={mountRef} style={{ position: 'absolute', inset: 0 }} />

      {webglError && (
        <div
          className="glass-panel"
          style={{
            position: 'fixed',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            padding: 20,
            borderRadius: 18,
            zIndex: 50,
            maxWidth: 420,
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: 15, marginBottom: 8 }}>WebGL 渲染不可用</div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            {webglError}。仍可通过右上角「情境目录」或「星途航线」管理待办，数据不会丢失。
          </div>
        </div>
      )}

      {/* A-Class Spatial Typography & Empty Satellite */}
      {!hideCanvasChrome && (
        <SpatialLabels
          labels={labels}
          hideEmptySatellite={
            tutorialOpen &&
            (tutorialStepId === 'prologue' ||
              tutorialStepId === 'ai-recall' ||
              tutorialStepId === 'condense-task')
          }
        />
      )}

      {/* Minimal Top Global Chrome */}
      {activeSurface !== 'atelier' && activeSurface !== 'observatory' && (
        <HudOverlay
          onSkipNav={() => engineRef.current?.skipNavigation()}
          onResetOverview={() => engineRef.current?.resetOverview()}
          onReplayTutorial={() => {
            closeSurface();
            setRemoteWaypointsOpen(false);
            engineRef.current?.focusHostPlanetIdle();
            setTutorialOpen(true);
          }}
        />
      )}

      {/* Active Route Top-Center Cruise Ribbon */}
      <ActiveRouteRibbon />

      {/* B-Class Frameless Satellite Experiences & AI Whispering Dust */}
      <SatelliteActionBar
        onCompleteSatellite={(taskId) => engineRef.current?.completeSatelliteWithFX(taskId)}
        onPulseSatellite={(taskId) => engineRef.current?.pulseSatellite(taskId)}
      />

      {/* Bottom Thought Capture Comet Dock */}
      {!hideCanvasChrome && activeSurface !== 'task_editor' && (
        <CometDock
          onCaptureComet={(taskId, planetId) => engineRef.current?.triggerCaptureAnimation(taskId, planetId)}
        />
      )}

      {/* Mutually-Exclusive Independent Floating Fragments (Zero Monolithic Drawers!) */}
      {!tutorialOpen && <ObservationMoment />}
      <OnboardingCallout
        open={tutorialOpen}
        sidebarOpen={activeSurface === 'context_index'}
        labels={labels}
        onStepChange={setTutorialStepId}
        onShowDistantUniverse={() => engineRef.current?.showDistantUniverseView()}
        onFocusPlanetIdle={() => engineRef.current?.focusHostPlanetIdle()}
        onReturnIdle={() => engineRef.current?.setIdlePlanetView()}
        onGraduated={() => {
          engineRef.current?.showDistantUniverseView();
          setRemoteWaypointsOpen(true);
        }}
        onClose={() => setTutorialOpen(false)}
      />
      <RemoteWaypointsOverlay
        open={remoteWaypointsOpen && !tutorialOpen}
        labels={labels}
        onClose={() => setRemoteWaypointsOpen(false)}
      />
      <ContextIndexFragment />
      <TaskEditorFragment />
      <CelestialAtelierFragment />
      <ObservatoryFragment
        onTriggerScanWave={() => engineRef.current?.triggerStationScanWave()}
        onCompleteSatellite={(taskId) => engineRef.current?.completeSatelliteWithFX(taskId)}
      />
      <BlackHoleFragment />
      <AiSettingsFragment />
      <GravityCompass open={activeSurface === 'compass'} onClose={closeSurface} />
      <SearchModal />
      <BackupModal />
    </div>
  );
};

export default App;
