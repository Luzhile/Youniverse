import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Volume2, VolumeX } from 'lucide-react';
import { fuiAudio } from '../core/audio/fuiAudio';
import { SpatialLabelData } from '../data/types';
import { useUniverseStore } from '../store/useUniverseStore';

export const ONBOARDING_STORAGE_KEY = 'youniverse_onboarding_v4_done';

/**
 * Tutorial 3.0 — Task-Driven Interactive Spatial Onboarding
 * Grounded in HCI Tutorial Design Principles:
 * 1. Organized around ONE meaningful user mission instead of a passive UI button tour
 * 2. Real state-driven completion detection (Show & Do, not Next-Next-Next)
 * 3. Non-blocking autonomy: every step can be completed live OR skipped/exited anytime
 * 4. Resilient to interface changes, empty states, and user jump-aheads
 */
type MissionStepId = 'prologue' | 'ai-recall' | 'condense-task' | 'create-satellite' | 'open-compass';

interface MissionStep {
  id: MissionStepId;
  code: string;
  tag: string;
  accentColor: string;
  preferredSide: 'center' | 'auto-inward' | 'bottom-left';
  boxHalfW: number;
  boxHalfH: number;
}

const PROLOGUE_ITEMS = [
  {
    color: '#7DD3A8',
    name: '行星',
    subtitle: '任何情境',
    desc: '宿舍、数学课、亲密关系……\n每一个需要你肉体或灵魂在场的地方。',
  },
  {
    color: '#9BB9EB',
    name: '卫星',
    subtitle: '待办事项',
    desc: 'Youniverse中，你的记忆无需逞强，\n引力会替你想起。',
  },
  {
    color: '#DEC49C',
    name: '空间站',
    subtitle: '日程规划',
    desc: '在此规划好一天的航线，\n这是独属于你的宇宙的秩序。',
  },
] as const;

const MISSION_STEPS: MissionStep[] = [
  {
    id: 'prologue',
    code: 'YOUNIVERSE',
    tag: 'PROLOGUE',
    accentColor: '#B6D4FF',
    preferredSide: 'center',
    boxHalfW: 0,
    boxHalfH: 0,
  },
  {
    id: 'ai-recall',
    code: 'TASK 01 / 04',
    tag: 'AI RECALL',
    accentColor: '#C8B0E5',
    preferredSide: 'auto-inward',
    boxHalfW: 48,
    boxHalfH: 18,
  },
  {
    id: 'condense-task',
    code: 'TASK 02 / 04',
    tag: 'CONDENSE',
    accentColor: '#9BB9EB',
    preferredSide: 'auto-inward',
    boxHalfW: 44,
    boxHalfH: 30,
  },
  {
    id: 'create-satellite',
    code: 'TASK 03 / 04',
    tag: 'NEW SATELLITE',
    accentColor: '#DEC49C',
    preferredSide: 'auto-inward',
    boxHalfW: 32,
    boxHalfH: 32,
  },
  {
    id: 'open-compass',
    code: 'TASK 04 / 04',
    tag: 'COMPASS',
    accentColor: '#7DD3A8',
    preferredSide: 'bottom-left',
    boxHalfW: 28,
    boxHalfH: 28,
  },
];

type AnimStage = 'recognizing' | 'locked' | 'line' | 'panel' | 'decoded' | 'closing';

interface TargetAnchor {
  x: number;
  y: number;
  halfW: number;
  halfH: number;
  found: boolean;
}

interface OnboardingCalloutProps {
  open: boolean;
  sidebarOpen?: boolean;
  labels: SpatialLabelData[];
  onStepChange?: (stepId: MissionStepId) => void;
  onShowDistantUniverse?: () => void;
  onFocusPlanetIdle?: () => void;
  onReturnIdle?: () => void;
  onGraduated?: () => void;
  onClose: () => void;
}

const PANEL_W = 332;
const PANEL_EST_H = 182;
const VIEWPORT_PAD = 24;
const HERO_CHINESE_TITLE = '你的生活，略大于整个宇宙。';
const GLITCH_GLYPHS = '░▒▓┼╫◈◇⊹01//';

export const OnboardingCallout: React.FC<OnboardingCalloutProps> = ({
  open,
  sidebarOpen = false,
  labels,
  onStepChange,
  onShowDistantUniverse,
  onFocusPlanetIdle,
  onGraduated,
  onClose,
}) => {
  const activeSurface = useUniverseStore((s) => s.activeSurface);
  const selection = useUniverseStore((s) => s.selection);
  const planets = useUniverseStore((s) => s.planets);
  const tasks = useUniverseStore((s) => s.tasks);
  const suggestions = useUniverseStore((s) => s.suggestions);
  const aiEnabled = useUniverseStore((s) => s.aiEnabled);
  const aiLoading = useUniverseStore((s) => s.aiLoading);
  const setAiEnabled = useUniverseStore((s) => s.setAiEnabled);
  const showToast = useUniverseStore((s) => s.showToast);

  const [stepIndex, setStepIndex] = useState(0);
  const [stage, setStage] = useState<AnimStage>('recognizing');
  const [stepCompletedMsg, setStepCompletedMsg] = useState<string | null>(null);
  const [heroHeadlineVisible, setHeroHeadlineVisible] = useState(false);
  const [tapPromptVisible, setTapPromptVisible] = useState(false);
  const [heroGlitchText, setHeroGlitchText] = useState('');
  const [prologueItemIdx, setPrologueItemIdx] = useState<number>(-1);
  const [prologueGlitchName, setPrologueGlitchName] = useState('');
  const [prologueLine1, setPrologueLine1] = useState('');
  const [prologueLine2, setPrologueLine2] = useState('');
  const [prologueLine1Visible, setPrologueLine1Visible] = useState(false);
  const [prologueLine2Visible, setPrologueLine2Visible] = useState(false);
  const [muted, setMuted] = useState(() => fuiAudio.isMuted());
  const [anchor, setAnchor] = useState<TargetAnchor>(() => ({
    x: typeof window !== 'undefined' ? window.innerWidth * 0.45 : 600,
    y: typeof window !== 'undefined' ? window.innerHeight * 0.5 : 360,
    halfW: 48,
    halfH: 24,
    found: false,
  }));

  const labelsRef = useRef(labels);
  labelsRef.current = labels;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const onShowDistantRef = useRef(onShowDistantUniverse);
  onShowDistantRef.current = onShowDistantUniverse;
  const onFocusPlanetIdleRef = useRef(onFocusPlanetIdle);
  onFocusPlanetIdleRef.current = onFocusPlanetIdle;

  const hostPlanetIdRef = useRef<string | null>(null);
  const baselinePotentialCountRef = useRef<number>(0);
  const baselineSatCountRef = useRef<number>(0);
  const sawAiLoadingRef = useRef<boolean>(false);
  const lockedPotentialIdRef = useRef<string | null>(null);
  const completingRef = useRef(false);
  const condensedWaitTimerRef = useRef<number | null>(null);
  const earlyCompletedHandledRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const step = MISSION_STEPS[stepIndex] ?? MISSION_STEPS[0];

  useEffect(() => {
    if (open) {
      onStepChange?.(step.id);
    }
  }, [open, step.id, onStepChange]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    if (condensedWaitTimerRef.current !== null) {
      window.clearTimeout(condensedWaitTimerRef.current);
      condensedWaitTimerRef.current = null;
    }
  }, []);

  const markDoneAndClose = useCallback(
    (toastText?: string, restoreIdle = true, graduate = false) => {
      clearTimers();
      try {
        localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
      } catch {
        // ignore storage errors
      }
      if (graduate) {
        onGraduated?.();
      } else if (restoreIdle) {
        const st = useUniverseStore.getState();
        if (st.selection?.type === 'satellite' && hostPlanetIdRef.current) {
          st.selectEntity({ type: 'planet', id: hostPlanetIdRef.current }, true);
        } else {
          onFocusPlanetIdleRef.current?.();
        }
      }
      if (toastText) {
        showToast(toastText);
      }
      onClose();
    },
    [clearTimers, onClose, onGraduated, showToast]
  );

  // Unlock Web Audio on first user interaction
  useEffect(() => {
    if (!open) return;
    const unlock = () => fuiAudio.unlock();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [open]);

  // Reset mission cleanly when opened
  useEffect(() => {
    if (open) {
      hostPlanetIdRef.current = null;
      lockedPotentialIdRef.current = null;
      completingRef.current = false;
      setStepCompletedMsg(null);
      setMuted(fuiAudio.isMuted());
      setStepIndex(0);
    } else {
      clearTimers();
    }
  }, [open, clearTimers]);

  const transitionTo = useCallback(
    (nextIdx: number | 'close', restoreIdle = true, graduate = false) => {
      if (stage === 'closing') return;
      clearTimers();
      completingRef.current = false;
      setStepCompletedMsg(null);
      fuiAudio.unlock();
      fuiAudio.playWhoosh();
      setStage('closing');

      const t = window.setTimeout(() => {
        if (nextIdx === 'close') {
          markDoneAndClose(undefined, restoreIdle, graduate);
        } else {
          setStepIndex(nextIdx);
        }
      }, 210);
      timersRef.current = [t];
    },
    [stage, clearTimers, markDoneAndClose]
  );

  // Resolve host planet name safely (handles renamed or deleted preset planets)
  const hostPlanet = useMemo(() => {
    const id = hostPlanetIdRef.current;
    return (
      (id ? planets.find((p) => p.id === id) : undefined) ??
      planets.find((p) => p.id === 'planet-dorm') ??
      planets[0]
    );
  }, [planets, stepIndex]);

  const hostPotentials = useMemo(() => {
    const pid = hostPlanet?.id;
    if (!pid) return [];
    return suggestions.filter((s) => s.targetPlanetId === pid && s.state === 'potential');
  }, [suggestions, hostPlanet]);

  const hostSatCount = useMemo(() => {
    const pid = hostPlanet?.id;
    if (!pid) return 0;
    return tasks.filter((t) => t.placement === 'satellite' && t.planetId === pid).length;
  }, [tasks, hostPlanet]);

  // Choreograph camera/selection and record baseline counts on each step entry
  useEffect(() => {
    if (!open) return;
    clearTimers();
    completingRef.current = false;
    setStepCompletedMsg(null);

    const st = useUniverseStore.getState();
    const cur = MISSION_STEPS[stepIndex] ?? MISSION_STEPS[0];

    if (!hostPlanetIdRef.current) {
      const dorm = st.planets.find((p) => p.id === 'planet-dorm');
      if (dorm) hostPlanetIdRef.current = dorm.id;
      else if (st.selection?.type === 'planet') hostPlanetIdRef.current = st.selection.id;
      else if (st.planets[0]) hostPlanetIdRef.current = st.planets[0].id;
    }
    const pid = hostPlanetIdRef.current ?? st.planets[0]?.id ?? null;

    // If user has no planets at all (cleared universe), jump straight to compass step
    if (!pid && cur.id !== 'prologue' && cur.id !== 'open-compass') {
      setStepIndex(MISSION_STEPS.length - 1);
      return;
    }

    if (st.activeSurface === 'context_index') {
      st.closeSurface();
    }

    if (cur.id === 'prologue') {
      if (pid && (st.selection?.type !== 'planet' || st.selection.id !== pid)) {
        st.selectEntity({ type: 'planet', id: pid }, true);
      }
      // Ensure starting tutorial always sits at planet idle distance
      onFocusPlanetIdleRef.current?.();

      setHeroHeadlineVisible(false);
      setTapPromptVisible(false);
      setHeroGlitchText('');
      setPrologueItemIdx(-1);
      setPrologueGlitchName('');
      setPrologueLine1('');
      setPrologueLine2('');
      setPrologueLine1Visible(false);
      setPrologueLine2Visible(false);
      setStage('recognizing');
      let scrambleInterval: number | null = null;

      const t0 = window.setTimeout(() => fuiAudio.playSweep(), 140);
      const t1 = window.setTimeout(() => {
        setStage('panel');
        fuiAudio.playActivate();
      }, 520);
      const t2 = window.setTimeout(() => {
        setStage('decoded');
        setHeroHeadlineVisible(true);
        fuiAudio.playDecode();
        let frame = 0;
        const totalFrames = 16;
        const chars = Array.from(HERO_CHINESE_TITLE);
        scrambleInterval = window.setInterval(() => {
          frame += 1;
          const lockedCount = Math.floor((frame / totalFrames) * chars.length);
          const nextText = chars
            .map((ch, idx) => {
              if (idx < lockedCount) return ch;
              if (idx > lockedCount + 2) return ' ';
              return GLITCH_GLYPHS[(frame * 3 + idx * 5) % GLITCH_GLYPHS.length];
            })
            .join('');
          setHeroGlitchText(nextText);
          if (frame >= totalFrames) {
            setHeroGlitchText(HERO_CHINESE_TITLE);
            if (scrambleInterval !== null) {
              window.clearInterval(scrambleInterval);
              scrambleInterval = null;
            }
          }
        }, 36);
      }, 880);

      // Show breathing "轻触屏幕继续" ONLY after headline glitch-decode finishes
      const tTap = window.setTimeout(() => setTapPromptVisible(true), 1720);

      timersRef.current = [t0, t1, t2, tTap];
      return () => {
        clearTimers();
        if (scrambleInterval !== null) window.clearInterval(scrambleInterval);
      };
    }

    let baseDelay = 0;

    if (cur.id === 'ai-recall') {
      if (!st.aiEnabled) {
        setAiEnabled(true);
      }
      sawAiLoadingRef.current = false;
      baselinePotentialCountRef.current = pid
        ? st.suggestions.filter((s) => s.targetPlanetId === pid && s.state === 'potential').length
        : 0;
      if (pid && (st.selection?.type !== 'planet' || st.selection.id !== pid)) {
        st.selectEntity({ type: 'planet', id: pid }, true);
        window.setTimeout(() => onFocusPlanetIdleRef.current?.(), 60);
        baseDelay = 420;
      } else {
        onFocusPlanetIdleRef.current?.();
      }
    } else if (cur.id === 'condense-task') {
      // If user skipped Task 01 and there are no potentials on this planet, jump cleanly to Task 03 (create-satellite)
      const curPotentials = pid
        ? st.suggestions.filter((s) => s.targetPlanetId === pid && s.state === 'potential').length
        : 0;
      if (curPotentials === 0) {
        setStepIndex(3);
        return;
      }
      earlyCompletedHandledRef.current = false;
      lockedPotentialIdRef.current = null;
      baselineSatCountRef.current = pid
        ? st.tasks.filter((t) => t.placement === 'satellite' && t.planetId === pid).length
        : 0;
      if (pid && st.selection?.type !== 'planet' && st.selection?.type !== 'potential') {
        st.selectEntity({ type: 'planet', id: pid }, true);
        onFocusPlanetIdleRef.current?.();
        baseDelay = 380;
      }
    } else if (cur.id === 'create-satellite') {
      // Gently turn camera back to face the host planet before showing the new-satellite callout
      baselineSatCountRef.current = pid
        ? st.tasks.filter((t) => t.placement === 'satellite' && t.planetId === pid).length
        : 0;
      if (pid && (st.selection?.type !== 'planet' || st.selection.id !== pid)) {
        st.selectEntity({ type: 'planet', id: pid }, true);
        window.setTimeout(() => onFocusPlanetIdleRef.current?.(), 80);
        baseDelay = 1350;
      } else {
        onFocusPlanetIdleRef.current?.();
        baseDelay = 620;
      }
    } else if (cur.id === 'open-compass') {
      if (pid && st.selection?.type !== 'planet') {
        st.selectEntity({ type: 'planet', id: pid }, true);
      }
      // Keep camera at calm idle distance while opening Gravity Compass (remote pull-back happens AFTER graduation)
      onFocusPlanetIdleRef.current?.();
      baseDelay = 320;
    }

    setStage('recognizing');
    const t0 = window.setTimeout(() => fuiAudio.playPing(), baseDelay);
    const t1 = window.setTimeout(() => {
      setStage('locked');
      fuiAudio.playLock();
    }, baseDelay + 180);
    const t2 = window.setTimeout(() => {
      setStage('line');
      fuiAudio.playSweep();
    }, baseDelay + 380);
    const t3 = window.setTimeout(() => {
      setStage('panel');
      fuiAudio.playActivate();
    }, baseDelay + 660);
    const t4 = window.setTimeout(() => {
      setStage('decoded');
      fuiAudio.playDecode();
    }, baseDelay + 920);

    timersRef.current = [t0, t1, t2, t3, t4];
    return clearTimers;
  }, [open, stepIndex, clearTimers, setAiEnabled]);

  // Staggered glitch-decode animation:
  // 1) Left term (行星/卫星/空间站) locks centered first
  // 2) +1.6s later, left term glides left and right description reveals line-by-line slowly
  useEffect(() => {
    if (!open || step.id !== 'prologue' || prologueItemIdx < 0) return;
    const item = PROLOGUE_ITEMS[prologueItemIdx];
    if (!item) return;

    const [line1Raw = '', line2Raw = ''] = item.desc.split('\n');
    setPrologueLine1Visible(false);
    setPrologueLine2Visible(false);
    setPrologueLine1('');
    setPrologueLine2('');
    fuiAudio.playDecode();

    const nameChars = Array.from(item.name);
    let nameFrame = 0;
    const nameTotalFrames = 12;

    const nameInterval = window.setInterval(() => {
      nameFrame += 1;
      const lockedName = Math.floor((nameFrame / nameTotalFrames) * nameChars.length);
      setPrologueGlitchName(
        nameChars
          .map((ch, idx) => {
            if (idx < lockedName) return ch;
            return GLITCH_GLYPHS[(nameFrame * 3 + idx * 5) % GLITCH_GLYPHS.length];
          })
          .join('')
      );
      if (nameFrame >= nameTotalFrames) {
        setPrologueGlitchName(item.name);
        window.clearInterval(nameInterval);
      }
    }, 40);

    let line1Interval: number | null = null;
    let line2Interval: number | null = null;
    let line2Timer: number | null = null;

    const runLineDecode = (
      raw: string,
      setter: React.Dispatch<React.SetStateAction<string>>,
      onDone: () => void
    ) => {
      const chars = Array.from(raw);
      let frame = 0;
      const totalFrames = 22;
      return window.setInterval(() => {
        frame += 1;
        const locked = Math.floor((frame / totalFrames) * chars.length);
        setter(
          chars
            .map((ch, idx) => {
              if (idx < locked) return ch;
              if (idx > locked + 3) return ' ';
              return GLITCH_GLYPHS[(frame * 5 + idx * 3) % GLITCH_GLYPHS.length];
            })
            .join('')
        );
        if (frame >= totalFrames) {
          setter(raw);
          onDone();
        }
      }, 48);
    };

    const descDelayTimer = window.setTimeout(() => {
      setPrologueLine1Visible(true);
      fuiAudio.playDecode();
      line1Interval = runLineDecode(line1Raw, setPrologueLine1, () => {
        if (line1Interval !== null) {
          window.clearInterval(line1Interval);
          line1Interval = null;
        }
      });

      if (line2Raw) {
        line2Timer = window.setTimeout(() => {
          setPrologueLine2Visible(true);
          fuiAudio.playDecode();
          line2Interval = runLineDecode(line2Raw, setPrologueLine2, () => {
            if (line2Interval !== null) {
              window.clearInterval(line2Interval);
              line2Interval = null;
            }
          });
        }, 950);
      }
    }, 1620);

    return () => {
      window.clearInterval(nameInterval);
      window.clearTimeout(descDelayTimer);
      if (line2Timer !== null) window.clearTimeout(line2Timer);
      if (line1Interval !== null) window.clearInterval(line1Interval);
      if (line2Interval !== null) window.clearInterval(line2Interval);
    };
  }, [open, step.id, prologueItemIdx]);

  // =========================================================================
  // REAL STATE-DRIVEN COMPLETION DETECTION (Principle 1 & 4: Do, not Next-Next)
  // =========================================================================

  // Task 01 completion: user triggered AI recall (new potentials appeared OR an AI run completed on replay)
  useEffect(() => {
    if (!open || step.id !== 'ai-recall' || completingRef.current) return;
    if (aiLoading) {
      sawAiLoadingRef.current = true;
      return;
    }
    const triggeredRunWithPotentials = sawAiLoadingRef.current && hostPotentials.length > 0;
    if (hostPotentials.length > baselinePotentialCountRef.current || triggeredRunWithPotentials) {
      completingRef.current = true;
      setStepCompletedMsg(`外轨上已出现${hostPotentials.length}颗未成形的卫星`);
      fuiAudio.playLock();
      const t = window.setTimeout(() => {
        transitionTo(2);
      }, 2000);
      timersRef.current.push(t);
    }
  }, [open, step.id, aiLoading, hostPotentials.length, transitionTo]);

  // Task 02 completion: WAIT until condensation actually commits to tasks (prevents leaking +1 into Task 03!)
  const isCondensingOnHost = useMemo(() => {
    const pid = hostPlanet?.id;
    if (!pid) return false;
    return suggestions.some((s) => s.targetPlanetId === pid && s.state === 'condensing');
  }, [suggestions, hostPlanet]);

  useEffect(() => {
    if (!open || step.id !== 'condense-task') return;

    // Case A: User completed (or archived) the newly condensed satellite during the 4s admiration window
    if (
      completingRef.current &&
      !earlyCompletedHandledRef.current &&
      (hostSatCount <= baselineSatCountRef.current || selection?.type === 'planet')
    ) {
      earlyCompletedHandledRef.current = true;
      if (condensedWaitTimerRef.current !== null) {
        window.clearTimeout(condensedWaitTimerRef.current);
        condensedWaitTimerRef.current = null;
      }
      setStepCompletedMsg('已完成该待办，正转向行星…');
      onFocusPlanetIdleRef.current?.();
      const t = window.setTimeout(() => {
        transitionTo(3);
      }, 1350);
      timersRef.current.push(t);
      return;
    }

    if (completingRef.current) return;

    // Case B: Condensation just committed -> stay 4s so user can admire/complete the new satellite
    if (hostSatCount > baselineSatCountRef.current) {
      completingRef.current = true;
      earlyCompletedHandledRef.current = false;
      setStepCompletedMsg('已收入轨道，成为正式待办');
      fuiAudio.playLock();
      condensedWaitTimerRef.current = window.setTimeout(() => {
        condensedWaitTimerRef.current = null;
        transitionTo(3);
      }, 4000);
    } else if (isCondensingOnHost) {
      setStepCompletedMsg('正在凝聚为正式待办…');
    }
  }, [open, step.id, isCondensingOnHost, hostSatCount, selection?.type, transitionTo]);

  // Task 03 completion: user creates a brand-new satellite via dashed "+ 新建卫星"
  useEffect(() => {
    if (!open || step.id !== 'create-satellite' || completingRef.current) return;
    if (hostSatCount > baselineSatCountRef.current) {
      completingRef.current = true;
      setStepCompletedMsg('新卫星已入轨');
      fuiAudio.playLock();
      const t = window.setTimeout(() => {
        transitionTo(4);
      }, 1500);
      timersRef.current.push(t);
    }
  }, [open, step.id, hostSatCount, transitionTo]);

  // Task 04 completion: user opened Gravity Compass (click or Space / G) -> graduate to remote deep-space view!
  useEffect(() => {
    if (!open || step.id !== 'open-compass' || completingRef.current) return;
    if (activeSurface === 'compass') {
      completingRef.current = true;
      fuiAudio.playLock();
      markDoneAndClose('已完成新手实战 · 可点选远方星标起航', false, true);
    }
  }, [open, step.id, activeSurface, markDoneAndClose]);

  // Live target anchor tracking (follows DOM controls & 3D potential nebulae)
  useEffect(() => {
    if (!open) return;
    const curStep = MISSION_STEPS[stepIndex] ?? MISSION_STEPS[0];
    if (curStep.id === 'prologue') return;
    let rafId = 0;

    const resolveTarget = (): TargetAnchor => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const cur = MISSION_STEPS[stepIndex] ?? MISSION_STEPS[0];

      if (cur.id === 'ai-recall') {
        const el = document.querySelector<HTMLElement>('[data-tour="ai-associate-btn"]');
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            return {
              x: rect.left + rect.width / 2,
              y: rect.top + rect.height / 2,
              halfW: Math.max(cur.boxHalfW, rect.width / 2 + 10),
              halfH: Math.max(cur.boxHalfH, rect.height / 2 + 8),
              found: true,
            };
          }
        }
        return { x: vw * 0.45, y: vh * 0.36, halfW: cur.boxHalfW, halfH: cur.boxHalfH, found: false };
      }

      if (cur.id === 'condense-task') {
        // Sub-state A: user already clicked a potential nebula -> lock directly onto "凝聚为卫星" button!
        if (selectionRef.current?.type === 'potential') {
          const btn = document.querySelector<HTMLElement>('[data-tour="condense-potential-btn"]');
          if (btn) {
            const rect = btn.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
              return {
                x: rect.left + rect.width / 2,
                y: rect.top + rect.height / 2,
                halfW: Math.max(46, rect.width / 2 + 10),
                halfH: Math.max(18, rect.height / 2 + 8),
                found: true,
              };
            }
          }
        }

        // Sub-state B: potential nebulae exist around planet -> lock onto a clearly visible nebula AWAY from planet occlusion
        const pid = hostPlanetIdRef.current;
        const planetLabel = pid
          ? labelsRef.current.find((l) => l.type === 'planet' && l.id === pid)
          : undefined;
        const px = planetLabel?.x ?? vw * 0.45;
        const py = planetLabel?.y ?? vh * 0.5;

        const potCandidates = labelsRef.current.filter(
          (l) =>
            l.type === 'potential' &&
            l.x > 80 &&
            l.x < vw - 110 &&
            l.y > 80 &&
            l.y < vh - 100
        );
        let picked = lockedPotentialIdRef.current
          ? potCandidates.find((l) => l.id === lockedPotentialIdRef.current)
          : undefined;

        // If locked nebula drifted behind the host planet, switch to a clearer one
        if (picked && Math.hypot(picked.x - px, picked.y - py) < 88 && potCandidates.length > 1) {
          picked = undefined;
        }

        if (!picked && potCandidates.length > 0) {
          picked = [...potCandidates].sort((a, b) => {
            const clearA = Math.hypot(a.x - px, a.y - py) + a.opacity * 80;
            const clearB = Math.hypot(b.x - px, b.y - py) + b.opacity * 80;
            return clearB - clearA;
          })[0];
          lockedPotentialIdRef.current = picked.id;
        }
        if (picked) {
          return {
            x: Math.min(vw - 90, Math.max(90, picked.x + 12)),
            y: Math.min(vh - 100, Math.max(90, picked.y + 4)),
            halfW: 40,
            halfH: 26,
            found: true,
          };
        }

        // Sub-state C (graceful fallback if user skipped Task 01): lock onto dashed "+" empty satellite!
        const emptyBtn = document.querySelector<HTMLElement>('[data-tour="empty-satellite"]');
        if (emptyBtn) {
          const rect = emptyBtn.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            return {
              x: rect.left + rect.width / 2,
              y: rect.top + rect.height / 2,
              halfW: Math.max(30, rect.width / 2 + 8),
              halfH: Math.max(30, rect.height / 2 + 8),
              found: true,
            };
          }
        }
        return { x: vw * 0.55, y: vh * 0.46, halfW: cur.boxHalfW, halfH: cur.boxHalfH, found: false };
      }

      if (cur.id === 'create-satellite') {
        const emptyBtn = document.querySelector<HTMLElement>('[data-tour="empty-satellite"]');
        if (emptyBtn) {
          const rect = emptyBtn.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            return {
              x: rect.left + rect.width / 2,
              y: rect.top + rect.height / 2,
              halfW: Math.max(cur.boxHalfW, rect.width / 2 + 8),
              halfH: Math.max(cur.boxHalfH, rect.height / 2 + 8),
              found: true,
            };
          }
        }
        return { x: vw * 0.58, y: vh * 0.46, halfW: cur.boxHalfW, halfH: cur.boxHalfH, found: false };
      }

      if (cur.id === 'open-compass') {
        const el = document.querySelector<HTMLElement>('[data-tour="compass-btn"]');
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            return {
              x: rect.left + rect.width / 2,
              y: rect.top + rect.height / 2,
              halfW: Math.max(cur.boxHalfW, rect.width / 2 + 8),
              halfH: Math.max(cur.boxHalfH, rect.height / 2 + 8),
              found: true,
            };
          }
        }
        return { x: vw - 100, y: 40, halfW: cur.boxHalfW, halfH: cur.boxHalfH, found: false };
      }

      return { x: vw / 2, y: vh / 2, halfW: 0, halfH: 0, found: true };
    };

    const isDomTracked =
      curStep.id === 'ai-recall' ||
      curStep.id === 'create-satellite' ||
      curStep.id === 'open-compass';

    const tick = () => {
      const next = resolveTarget();
      setAnchor((prev) => {
        if (
          prev.found === next.found &&
          Math.abs(prev.x - next.x) < 0.5 &&
          Math.abs(prev.y - next.y) < 0.5 &&
          Math.abs(prev.halfW - next.halfW) < 0.5 &&
          Math.abs(prev.halfH - next.halfH) < 0.5
        ) {
          return prev;
        }
        if (isDomTracked || selectionRef.current?.type === 'potential' || (!prev.found && next.found)) {
          return next;
        }
        return {
          x: prev.x + (next.x - prev.x) * 0.28,
          y: prev.y + (next.y - prev.y) * 0.28,
          halfW: next.halfW,
          halfH: next.halfH,
          found: next.found,
        };
      });
      rafId = requestAnimationFrame(tick);
    };

    setAnchor(resolveTarget());
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [open, stepIndex]);

  const advancePrologue = useCallback(() => {
    fuiAudio.unlock();
    if (prologueItemIdx < 0) {
      clearTimers();
      setPrologueItemIdx(0);
    } else if (prologueItemIdx < PROLOGUE_ITEMS.length - 1) {
      setPrologueItemIdx((prev) => prev + 1);
    } else {
      transitionTo(1);
    }
  }, [prologueItemIdx, clearTimers, transitionTo]);

  // Keyboard support: Esc exits anytime; Enter / ArrowRight advances Prologue concepts -> Task 01
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        transitionTo('close');
      } else if ((e.key === 'Enter' || e.key === 'ArrowRight') && stepIndex === 0) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        advancePrologue();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, stepIndex, transitionTo, advancePrologue]);

  // Compute panel placement & chamfered leader polyline geometry (guaranteed never to obscure target)
  const layout = useMemo(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
    const panelW = Math.min(PANEL_W, vw - VIEWPORT_PAD * 2);
    const rightBound = sidebarOpen ? Math.max(vw - 360, VIEWPORT_PAD + panelW) : vw - VIEWPORT_PAD;

    let panelX = anchor.x + anchor.halfW + 80;
    let panelY = anchor.y - PANEL_EST_H * 0.44;
    let attachEdge: 'left' | 'right' = 'left';

    if (step.preferredSide === 'bottom-left') {
      panelX = anchor.x - anchor.halfW - 64 - panelW;
      panelY = anchor.y + anchor.halfH + 42;
      attachEdge = 'right';
    } else if (step.preferredSide === 'auto-inward') {
      // On Task 02 when Whispering Dust is open on right, always place callout cleanly on the left
      if (selection?.type === 'potential' || anchor.x > rightBound * 0.5) {
        panelX = anchor.x - anchor.halfW - 76 - panelW;
        panelY = anchor.y - PANEL_EST_H * 0.42;
        attachEdge = 'right';
      } else {
        panelX = anchor.x + anchor.halfW + 76;
        panelY = anchor.y - PANEL_EST_H * 0.42;
        attachEdge = 'left';
      }
    }

    panelX = Math.max(VIEWPORT_PAD, Math.min(rightBound - panelW, panelX));
    panelY = Math.max(VIEWPORT_PAD + 42, Math.min(vh - PANEL_EST_H - VIEWPORT_PAD - 20, panelY));

    const endX = attachEdge === 'left' ? panelX : panelX + panelW;
    const endY = panelY + 34;

    const dx = endX - anchor.x;
    const dy = endY - anchor.y;
    let startX = anchor.x;
    let startY = anchor.y;

    if (step.preferredSide === 'bottom-left') {
      startX = anchor.x - anchor.halfW * 0.72;
      startY = anchor.y + anchor.halfH + 4;
    } else {
      const sign = dx >= 0 ? 1 : -1;
      startX = anchor.x + sign * (anchor.halfW + 6);
      startY = anchor.y + Math.max(-anchor.halfH * 0.5, Math.min(anchor.halfH * 0.5, dy * 0.25));
    }

    const deltaY = endY - startY;
    const diagLen = Math.min(Math.abs(deltaY), Math.max(24, Math.abs(endX - startX) * 0.46));
    const dirX = endX >= startX ? 1 : -1;
    const elbowX = startX + dirX * diagLen;
    const elbowY = endY;

    const seg1 = Math.hypot(elbowX - startX, elbowY - startY);
    const seg2 = Math.hypot(endX - elbowX, endY - elbowY);
    const totalLen = Math.max(1, seg1 + seg2);

    const points = `${startX.toFixed(1)},${startY.toFixed(1)} ${elbowX.toFixed(1)},${elbowY.toFixed(1)} ${endX.toFixed(1)},${endY.toFixed(1)}`;

    return {
      panelW,
      panelX,
      panelY,
      startX,
      startY,
      elbowX,
      elbowY,
      endX,
      endY,
      points,
      totalLen,
    };
  }, [anchor, step.preferredSide, sidebarOpen, selection?.type]);

  // Hide callout unobtrusively if user opens another unrelated full-screen surface (e.g. search/atelier)
  if (!open || (activeSurface !== 'none' && activeSurface !== 'context_index')) return null;

  const isLockedOrLater = stage !== 'recognizing' && stage !== 'closing';
  const showLine = stage === 'line' || stage === 'panel' || stage === 'decoded';
  const showPanel = stage === 'panel' || stage === 'decoded';
  const showDecoded = stage === 'decoded';
  const isClosing = stage === 'closing';

  const expand = stage === 'recognizing' ? 16 : isClosing ? 12 : 0;
  const hw = anchor.halfW + expand;
  const hh = anchor.halfH + expand;
  const cornerLen = 10;

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    fuiAudio.setMuted(next);
    if (!next) {
      fuiAudio.unlock();
      fuiAudio.playPing();
    }
  };

  // Dynamic, state-aware concise copy (Action + Purpose in 1–2 short sentences)
  const planetName = hostPlanet?.name ?? '宿舍';
  const isIntro = step.id === 'prologue';

  const dynamicContent = (() => {
    if (step.id === 'ai-recall') {
      return {
        title: '唤醒 AI 联想',
        line: !aiEnabled
          ? '请先开启 AI 联想，再点击「启动联想」查看外轨浮现的未成形卫星。'
          : `让AI顺着“${planetName}”，替你想起还未做的二三事`,
      };
    }
    if (step.id === 'condense-task') {
      if (selection?.type === 'potential') {
        return {
          title: '点击「凝聚为卫星」',
          line: '',
        };
      }
      return {
        title: '收编未成形的想法',
        line: '点选一颗，将其凝聚为正式待办卫星',
      };
    }
    if (step.id === 'create-satellite') {
      return {
        title: '新建一颗待办卫星',
        line: '点击虚线「+」，在三种卫星类型中选择一种。按 Tab 可查看行星的所有卫星。',
      };
    }
    return {
      title: '打开引力罗盘',
      line: '点击右上角罗盘或按 Space，飞往其他场景。',
    };
  })();

  const activeAccent = stepCompletedMsg ? '#7DD3A8' : step.accentColor;

  const isIntroHeadlineOnly = isIntro && prologueItemIdx < 0;

  return (
    <div
      onClick={isIntroHeadlineOnly ? advancePrologue : undefined}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        pointerEvents: isIntro ? 'auto' : 'none',
        cursor: isIntroHeadlineOnly ? 'pointer' : 'default',
        overflow: 'hidden',
      }}
    >
      {/* Dimmed cosmic veil ONLY during opening Prologue */}
      <div
        style={{
          position: 'fixed',
          inset: 0,
          background: 'radial-gradient(circle at 50% 48%, rgba(6, 10, 18, 0.76) 0%, rgba(2, 3, 6, 0.92) 100%)',
          WebkitBackdropFilter: isIntro && !isClosing ? 'blur(8px)' : 'blur(0px)',
          backdropFilter: isIntro && !isClosing ? 'blur(8px)' : 'blur(0px)',
          opacity: isIntro && !isClosing ? 1 : 0,
          pointerEvents: 'none',
          transition: 'opacity 680ms cubic-bezier(0.22, 1, 0.36, 1), backdrop-filter 680ms ease',
        }}
      />

      {/* Horizontal calibration beam before Prologue unfolds */}
      {isIntro && !isClosing && <div key={`horizon-${stepIndex}`} className="fui-hero-horizon" />}

      {/* Precision SVG layer: Target Lock Reticle + Chamfered Leader Line */}
      {!isIntro && anchor.found && (
        <svg
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            overflow: 'visible',
            pointerEvents: 'none',
          }}
        >
          <defs>
            <filter id="fui-glow" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="1.6" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <g
            style={{
              opacity: isClosing ? 0 : 1,
              transition: 'opacity 200ms ease',
            }}
          >
            {isLockedOrLater && (
              <circle
                key={`pulse-${stepIndex}-${selection?.type ?? 'none'}`}
                cx={anchor.x}
                cy={anchor.y}
                r={Math.min(anchor.halfW, anchor.halfH) + 4}
                fill="none"
                stroke={stepCompletedMsg ? 'rgba(125, 211, 168, 0.72)' : 'rgba(186, 214, 255, 0.55)'}
                strokeWidth="0.9"
                className="fui-lock-pulse"
              />
            )}

            <circle
              cx={anchor.x}
              cy={anchor.y}
              r={Math.min(anchor.halfW, anchor.halfH) + (stage === 'recognizing' ? 12 : 3)}
              fill="none"
              stroke={stepCompletedMsg ? 'rgba(125, 211, 168, 0.38)' : 'rgba(196, 220, 255, 0.24)'}
              strokeWidth="0.75"
              strokeDasharray="3 5"
              style={{
                transition: 'r 260ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            />

            <g
              stroke={stepCompletedMsg ? 'rgba(125, 211, 168, 0.92)' : 'rgba(214, 232, 255, 0.88)'}
              strokeWidth="1.1"
              fill="none"
              filter="url(#fui-glow)"
            >
              <path
                d={`M ${anchor.x - hw} ${anchor.y - hh + cornerLen} L ${anchor.x - hw} ${anchor.y - hh} L ${anchor.x - hw + cornerLen} ${anchor.y - hh}`}
              />
              <path
                d={`M ${anchor.x + hw - cornerLen} ${anchor.y - hh} L ${anchor.x + hw} ${anchor.y - hh} L ${anchor.x + hw} ${anchor.y - hh + cornerLen}`}
              />
              <path
                d={`M ${anchor.x + hw} ${anchor.y + hh - cornerLen} L ${anchor.x + hw} ${anchor.y + hh} L ${anchor.x + hw - cornerLen} ${anchor.y + hh}`}
              />
              <path
                d={`M ${anchor.x - hw + cornerLen} ${anchor.y + hh} L ${anchor.x - hw} ${anchor.y + hh} L ${anchor.x - hw} ${anchor.y + hh - cornerLen}`}
              />
            </g>

            <text
              x={anchor.x - hw}
              y={anchor.y - hh - 7}
              fill={stepCompletedMsg ? 'rgba(145, 224, 184, 0.85)' : 'rgba(186, 212, 248, 0.62)'}
              fontSize="10.5"
              fontFamily="JetBrains Mono, ui-monospace, monospace"
              letterSpacing="0.14em"
            >
              {stepCompletedMsg
                ? 'CONFIRMED'
                : `LOCK ${Math.round(anchor.x).toString().padStart(4, '0')}.${Math.round(anchor.y).toString().padStart(4, '0')}`}
            </text>
          </g>

          <g>
            <polyline
              points={layout.points}
              fill="none"
              stroke="rgba(155, 195, 255, 0.22)"
              strokeWidth="2.4"
              strokeDasharray={layout.totalLen}
              strokeDashoffset={showLine ? 0 : layout.totalLen}
              style={{
                transition: isClosing
                  ? 'stroke-dashoffset 190ms cubic-bezier(0.4, 0, 1, 1)'
                  : 'stroke-dashoffset 280ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            />
            <polyline
              points={layout.points}
              fill="none"
              stroke={stepCompletedMsg ? 'rgba(145, 224, 184, 0.85)' : 'rgba(222, 238, 255, 0.82)'}
              strokeWidth="0.95"
              strokeDasharray={layout.totalLen}
              strokeDashoffset={showLine ? 0 : layout.totalLen}
              style={{
                transition: isClosing
                  ? 'stroke-dashoffset 190ms cubic-bezier(0.4, 0, 1, 1)'
                  : 'stroke-dashoffset 280ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            />
            <circle
              cx={layout.startX}
              cy={layout.startY}
              r="2.2"
              fill="#E2EEFF"
              style={{ opacity: showLine ? 1 : 0, transition: 'opacity 160ms ease' }}
            />
            <circle
              cx={layout.elbowX}
              cy={layout.elbowY}
              r="1.4"
              fill="rgba(196, 222, 255, 0.72)"
              style={{ opacity: showLine ? 1 : 0, transition: 'opacity 180ms ease 110ms' }}
            />
            <circle
              cx={layout.endX}
              cy={layout.endY}
              r="2.6"
              fill="#DCEBFF"
              filter="url(#fui-glow)"
              style={{ opacity: showPanel ? 1 : 0, transition: 'opacity 160ms ease' }}
            />
          </g>
        </svg>
      )}

      {/* Chamfered Translucent Holographic FUI Panel */}
      <div
        className={`fui-callout-panel ${isIntro ? 'fui-callout-hero' : ''} ${showPanel ? 'is-open' : ''} ${isClosing ? 'is-closing' : ''}`}
        style={
          isIntro
            ? {
                position: 'fixed',
                left: '50%',
                top: '50%',
                width: 'min(760px, 90vw)',
                pointerEvents: showPanel ? 'auto' : 'none',
              }
            : {
                position: 'fixed',
                left: layout.panelX,
                top: layout.panelY,
                width: layout.panelW,
                pointerEvents: showPanel ? 'auto' : 'none',
              }
        }
      >
        {showPanel && (
          <div
            key={`scan-${stepIndex}`}
            className="fui-panel-scanline"
            style={isIntro ? { animationDuration: '980ms' } : undefined}
          />
        )}

        <div style={{ position: 'relative', zIndex: 2, padding: isIntro ? '34px 48px 30px' : '15px 18px 14px' }}>
          {/* Micro telemetry header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: isIntro ? 28 : 11,
              paddingBottom: 8,
              borderBottom: '0.5px solid rgba(188, 214, 250, 0.14)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: '50%',
                  background: activeAccent,
                  boxShadow: `0 0 8px ${activeAccent}`,
                  transition: 'background 260ms ease',
                }}
              />
              <span
                className="font-mono-tech"
                style={{
                  fontSize: 11.5,
                  letterSpacing: '0.16em',
                  color: 'rgba(196, 220, 252, 0.84)',
                }}
              >
                {step.code} · {step.tag}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleMute();
                }}
                title={muted ? '开启系统提示音' : '静音提示音'}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'rgba(186, 212, 248, 0.65)',
                  cursor: 'pointer',
                  padding: 2,
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  transitionTo('close');
                }}
                className="font-mono-tech"
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'rgba(186, 212, 248, 0.65)',
                  fontSize: 12,
                  letterSpacing: '0.08em',
                  cursor: 'pointer',
                  padding: '1px 2px',
                }}
              >
                退出
              </button>
            </div>
          </div>

          {/* Body */}
          <div
            style={{
              opacity: showDecoded ? 1 : 0,
              transform: showDecoded ? 'translateY(0)' : 'translateY(6px)',
              transition: 'opacity 380ms ease, transform 420ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            {isIntro ? (
              <div
                style={{
                  minHeight: 162,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '12px 0',
                }}
              >
                {isIntroHeadlineOnly ? (
                  /* Stage 1: Fixed-position headline + pre-reserved breathing prompt slot so headline never jumps */
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ minHeight: 56, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {heroHeadlineVisible && (
                        <div
                          key={`hero-glitch-${stepIndex}`}
                          className="font-song-title fui-glitch-text"
                          style={{
                            fontSize: 'clamp(30px, 3.8vw, 42px)',
                            fontWeight: 500,
                            color: '#F8FBFF',
                            letterSpacing: '0.14em',
                            lineHeight: 1.4,
                          }}
                        >
                          {heroGlitchText || HERO_CHINESE_TITLE}
                        </div>
                      )}
                    </div>
                    <div
                      className={`font-mono-tech ${tapPromptVisible ? 'fui-breath-prompt' : ''}`}
                      style={{
                        marginTop: 24,
                        height: 20,
                        fontSize: 12,
                        color: 'rgba(186, 212, 248, 0.85)',
                        letterSpacing: '0.2em',
                        opacity: tapPromptVisible ? undefined : 0,
                        transition: 'opacity 400ms ease',
                      }}
                    >
                      轻触屏幕继续
                    </div>
                  </div>
                ) : (
                  /* Stage 2: Left term starts centered, then glides smoothly left as hairline + line-by-line description expand */
                  PROLOGUE_ITEMS[prologueItemIdx] && (() => {
                    const activeItem = PROLOGUE_ITEMS[prologueItemIdx];
                    const [line1Raw = '', line2Raw = ''] = activeItem.desc.split('\n');
                    return (
                      <div
                        key={`prologue-concept-${prologueItemIdx}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          maxWidth: '100%',
                        }}
                      >
                        {/* Left: Term + Subtitle directly underneath */}
                        <div
                          className="fui-glitch-text"
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'flex-start',
                            gap: 5,
                            flexShrink: 0,
                          }}
                        >
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                            <span
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: '50%',
                                background: activeItem.color,
                                boxShadow: `0 0 12px ${activeItem.color}`,
                                flexShrink: 0,
                              }}
                            />
                            <span
                              className="font-song-title"
                              style={{
                                fontSize: 26,
                                fontWeight: 500,
                                color: '#F6FAFF',
                                letterSpacing: '0.12em',
                                lineHeight: 1.2,
                              }}
                            >
                              {prologueGlitchName || activeItem.name}
                            </span>
                          </div>
                          <span
                            style={{
                              paddingLeft: 18,
                              fontSize: 12.5,
                              color: 'rgba(186, 212, 248, 0.72)',
                              letterSpacing: '0.18em',
                            }}
                          >
                            {activeItem.subtitle}
                          </span>
                        </div>

                        {/* Expanding wrapper: starts at width 0 so left term is dead-center, then glides left smoothly */}
                        <div
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            overflow: 'hidden',
                            width: prologueLine1Visible ? 'min(420px, 55vw)' : 0,
                            marginLeft: prologueLine1Visible ? 26 : 0,
                            opacity: prologueLine1Visible ? 1 : 0,
                            transition:
                              'width 820ms cubic-bezier(0.16, 1, 0.3, 1), margin-left 820ms cubic-bezier(0.16, 1, 0.3, 1), opacity 520ms ease',
                          }}
                        >
                          <div
                            style={{
                              width: 1,
                              height: 48,
                              marginRight: 26,
                              background:
                                'linear-gradient(to bottom, transparent, rgba(206, 228, 255, 0.3), transparent)',
                              flexShrink: 0,
                            }}
                          />
                          <div
                            style={{
                              fontSize: 15,
                              lineHeight: 1.75,
                              color: 'rgba(232, 242, 255, 0.92)',
                              letterSpacing: '0.03em',
                              textAlign: 'left',
                              minWidth: 270,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 2,
                            }}
                          >
                            <div style={{ minHeight: 26 }}>
                              {prologueLine1Visible && (
                                <span
                                  key={`prologue-l1-${prologueItemIdx}`}
                                  className="fui-glitch-text"
                                  style={{ animationDuration: '1150ms' }}
                                >
                                  {prologueLine1 || line1Raw}
                                </span>
                              )}
                            </div>
                            {line2Raw && (
                              <div style={{ minHeight: 26 }}>
                                {prologueLine2Visible && (
                                  <span
                                    key={`prologue-l2-${prologueItemIdx}`}
                                    className="fui-glitch-text"
                                    style={{ animationDuration: '1150ms' }}
                                  >
                                    {prologueLine2 || line2Raw}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })()
                )}
              </div>
            ) : (
              <div>
                <div
                  style={{
                    fontSize: 16.5,
                    fontWeight: 500,
                    color: '#F6FAFF',
                    letterSpacing: '0.04em',
                    marginBottom: dynamicContent.line ? 8 : 0,
                  }}
                >
                  {dynamicContent.title}
                </div>
                {dynamicContent.line && (
                  <div
                    style={{
                      fontSize: 13.8,
                      lineHeight: 1.68,
                      color: 'rgba(235, 244, 255, 0.88)',
                      letterSpacing: '0.015em',
                    }}
                  >
                    {dynamicContent.line}
                  </div>
                )}

                {/* Completion Feedback Line (only shown once user completes the step) */}
                {stepCompletedMsg && (
                  <div
                    className="font-mono-tech"
                    style={{
                      marginTop: 10,
                      fontSize: 11.5,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      color: '#9BE0BC',
                      letterSpacing: '0.04em',
                    }}
                  >
                    <Check size={12} strokeWidth={2.2} />
                    <span>{stepCompletedMsg}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer (hidden during Stage 1 pure headline so user simply taps screen) */}
          {!isIntroHeadlineOnly && (
          <div
            style={{
              marginTop: isIntro ? 20 : 13,
              paddingTop: 10,
              borderTop: '0.5px solid rgba(188, 214, 250, 0.14)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            {isIntro ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                {PROLOGUE_ITEMS.map((item, idx) => (
                  <button
                    key={item.name}
                    type="button"
                    title={item.name}
                    onClick={() => {
                      clearTimers();
                      setPrologueItemIdx(idx);
                    }}
                    style={{
                      width: prologueItemIdx === idx ? 20 : 7,
                      height: 2.5,
                      border: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      background:
                        prologueItemIdx === idx
                          ? item.color
                          : idx < prologueItemIdx
                            ? 'rgba(176, 206, 246, 0.45)'
                            : 'rgba(176, 206, 246, 0.18)',
                      boxShadow: prologueItemIdx === idx ? `0 0 8px ${item.color}` : 'none',
                      transition: 'width 240ms cubic-bezier(0.16, 1, 0.3, 1), background 240ms ease',
                    }}
                  />
                ))}
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {MISSION_STEPS.slice(1).map((s, offsetIdx) => {
                  const realIdx = offsetIdx + 1;
                  return (
                    <span
                      key={s.id}
                      style={{
                        width: realIdx === stepIndex ? 20 : 8,
                        height: 2.5,
                        background:
                          realIdx === stepIndex
                            ? activeAccent
                            : realIdx < stepIndex
                              ? 'rgba(125, 211, 168, 0.6)'
                              : 'rgba(176, 206, 246, 0.16)',
                        boxShadow: realIdx === stepIndex ? `0 0 8px ${activeAccent}` : 'none',
                        transition: 'width 240ms cubic-bezier(0.16, 1, 0.3, 1), background 240ms ease',
                      }}
                    />
                  );
                })}
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              {isIntro ? (
                <button
                  type="button"
                  onClick={advancePrologue}
                  className="fui-next-btn"
                  style={{ padding: '8px 22px', fontSize: 13.5, letterSpacing: '0.06em' }}
                >
                  {prologueItemIdx < PROLOGUE_ITEMS.length - 1 ? '下一项 →' : '进入教程 →'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    stepIndex < MISSION_STEPS.length - 1
                      ? transitionTo(stepIndex + 1)
                      : transitionTo('close', false, true)
                  }
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'rgba(196, 218, 248, 0.68)',
                    fontSize: 12.5,
                    cursor: 'pointer',
                    padding: '3px 4px',
                    letterSpacing: '0.03em',
                  }}
                >
                  {stepIndex < MISSION_STEPS.length - 1 ? '跳过此步 →' : '完成引导'}
                </button>
              )}
            </div>
          </div>
          )}
        </div>
      </div>
    </div>
  );
};
