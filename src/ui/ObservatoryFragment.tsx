import React from 'react';
import { StationLab } from '../lab/StationLab';
import { useUniverseStore } from '../store/useUniverseStore';
import { useAnimatedPresence } from './useAnimatedPresence';

interface ObservatoryFragmentProps {
  onTriggerScanWave: () => void;
  onCompleteSatellite?: (taskId: string) => void;
}

/**
 * Youniverse Space Station — Observatory & Route Atelier
 * Full-screen dual-mode spatial planetarium (观测台) and 3D star-chart route stitching studio (航线规划台).
 */
export const ObservatoryFragment: React.FC<ObservatoryFragmentProps> = ({ onTriggerScanWave }) => {
  const activeSurface = useUniverseStore((s) => s.activeSurface);
  const closeSurface = useUniverseStore((s) => s.closeSurface);
  const { mounted, exiting } = useAnimatedPresence(activeSurface === 'observatory', 340);

  if (!mounted) return null;

  return (
    <>
      <div
        className={exiting ? 'station-aperture-exit' : 'station-vertical-open'}
        style={{ position: 'fixed', inset: 0, zIndex: 38 }}
      >
        <StationLab
          embedded
          onClose={closeSurface}
          onTriggerMainScanWave={onTriggerScanWave}
        />
      </div>
      {!exiting && (
        <>
          <div className="station-split-seam station-split-seam-top" />
          <div className="station-split-seam station-split-seam-bot" />
        </>
      )}
    </>
  );
};
