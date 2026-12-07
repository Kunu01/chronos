import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Play,
  Pause,
  RotateCw,
  Volume2,
  VolumeX,
  Layers,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  ChevronUp,
  Bell,
  Heart,
  Sparkles,
  X,
} from 'lucide-react';
import { apiRequest, optimizeCloudinaryUrl } from '../../utils/apiClient';
import { clamp } from '../../utils/coordinateMath';
import { useAuth } from '../../contexts/AuthContext';
import { useSocket } from '../../contexts/SocketContext';
import { useTheme } from '../../contexts/ThemeContext';
import { createRailwayAmbience, tactileSfx, triggerHaptic } from '../../utils/tactileSfx';
import WebGLErrorBoundary, { PolaroidFallbackList } from './WebGLErrorBoundary';
import TrainScene3D from './TrainScene3D';

const CAMERA_MODES = ['AUTO', 'FPP', 'TPP'];
const DEFAULT_STATIONS = [];

const ratioToTrackT = (ratio, count) => {
  if (count <= 1) return 0.2;
  return 0.06 + clamp(ratio, 0, 1) * 0.88;
};

const trackTToRatio = (t, count) => {
  if (count <= 1) return 0;
  return clamp((t - 0.06) / 0.88, 0, 1);
};

const formatMilestoneStamp = (rawDate) => {
  if (!rawDate) return 'CHRONOS ARCHIVE';
  const d = new Date(rawDate);
  if (Number.isNaN(d.getTime())) return String(rawDate).slice(0, 16).toUpperCase();
  return d
    .toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    .toUpperCase();
};

const TrainTimelineCanvas = ({
  themeMode = 'light',
  initialProgress = null,
  onProgressChange,
}) => {
  const { vaultToken } = useAuth();
  const { timelineVersion } = useSocket();
  const { theme } = useTheme();

  const [stations, setStations] = useState(DEFAULT_STATIONS);
  const [trackBoards, setTrackBoards] = useState([]);
  const [activeStationIdx, setActiveStationIdx] = useState(0);
  const [autopilot, setAutopilot] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [hornActive, setHornActive] = useState(false);
  const [selectedPolaroid, setSelectedPolaroid] = useState(null);
  const [polaroidPhotoIdx, setPolaroidPhotoIdx] = useState(0);
  const [polaroidFlipped, setPolaroidFlipped] = useState(false);
  const [fallback2DMode, setFallback2DMode] = useState(false);
  const [cameraMode, setCameraMode] = useState('AUTO');
  const [effectiveView, setEffectiveView] = useState('FPP');
  const [hasSwiped, setHasSwiped] = useState(false);

  const startT =
    typeof initialProgress === 'number' &&
    initialProgress >= 0.05 &&
    initialProgress <= 0.95
      ? initialProgress
      : 0.06;

  const progressBarRef = useRef(null);
  const telemetryDomRef = useRef(null);
  const targetProgressRef = useRef(startT);
  const currentProgressRef = useRef(startT);
  const cameraModeRef = useRef('AUTO');
  const autopilotRef = useRef(false);
  const velocityRef = useRef(0);
  const draggingRef = useRef(false);
  const mouseDownRef = useRef(false);
  const mouseDraggedDistRef = useRef(0);
  const lastYRef = useRef(null);
  const lastReportedSavedTRef = useRef(startT);
  const railwayAudioRef = useRef(null);
  const proximityGainRef = useRef(null);

  cameraModeRef.current = cameraMode;
  autopilotRef.current = autopilot;

  useEffect(() => {
    let mounted = true;
    const loadTimeline = async () => {
      try {
        const [data, boardsData] = await Promise.all([
          apiRequest('/memories', { token: vaultToken }).catch(() => []),
          apiRequest('/memories/boards', { token: vaultToken }).catch(() => []),
        ]);
        if (mounted && Array.isArray(data)) {
          setStations(data);
        }
        if (mounted && Array.isArray(boardsData)) {
          setTrackBoards(boardsData);
        }
      } catch {
        if (mounted) {
          setStations([]);
          setTrackBoards([]);
        }
      }
    };
    loadTimeline();
    return () => {
      mounted = false;
    };
  }, [vaultToken, timelineVersion]);

  const updateProgressBarDom = useCallback(
    (t) => {
      const ratio = trackTToRatio(t, stations.length);
      if (progressBarRef.current) {
        progressBarRef.current.style.width = `${Math.round(clamp(ratio, 0, 1) * 100)}%`;
      }
      if (
        onProgressChange &&
        Math.abs(t - lastReportedSavedTRef.current) > 0.015
      ) {
        lastReportedSavedTRef.current = t;
        onProgressChange(t);
      }
    },
    [stations.length, onProgressChange]
  );

  useEffect(() => {
    updateProgressBarDom(targetProgressRef.current);
  }, [stations.length, updateProgressBarDom]);

  // Direct Momentum + Soft Station Arrival Loop
  useEffect(() => {
    let rafId;
    let lastTime = performance.now();

    const step = (now) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      if (autopilotRef.current) {
        let next = targetProgressRef.current + 0.022 * dt;
        if (next > 0.94) next = 0.06;
        targetProgressRef.current = next;
        updateProgressBarDom(next);
      } else if (!draggingRef.current) {
        if (Math.abs(velocityRef.current) > 0.00008) {
          const next = clamp(
            targetProgressRef.current + velocityRef.current,
            0.05,
            0.95
          );
          targetProgressRef.current = next;
          velocityRef.current *= 0.88;
          updateProgressBarDom(next);
        } else if (stations.length > 1) {
          const stepSpan = 0.88 / (stations.length - 1);
          const idxFloat = (targetProgressRef.current - 0.06) / stepSpan;
          const nearest = Math.round(clamp(idxFloat, 0, stations.length - 1));
          const stationT = 0.06 + nearest * stepSpan;
          if (Math.abs(targetProgressRef.current - stationT) < stepSpan * 0.08) {
            const pulled =
              targetProgressRef.current +
              (stationT - targetProgressRef.current) * Math.min(1, dt * 3.0);
            targetProgressRef.current = pulled;
            updateProgressBarDom(pulled);
          }
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [stations.length, updateProgressBarDom]);

  // Touch swipe handlers: SWIPE BOTTOM -> UP moves train FORWARD
  const handleTouchStart = (e) => {
    if (e.touches.length !== 1) return;
    if (autopilotRef.current) setAutopilot(false);
    draggingRef.current = true;
    velocityRef.current = 0;
    lastYRef.current = e.touches[0].clientY;
    if (!hasSwiped) setHasSwiped(true);
  };

  const handleTouchMove = (e) => {
    if (!draggingRef.current || e.touches.length !== 1 || lastYRef.current === null) {
      return;
    }
    const currY = e.touches[0].clientY;
    const deltaY = lastYRef.current - currY;
    lastYRef.current = currY;

    const scale = 0.00042;
    const stepDelta = clamp(deltaY * scale, -0.025, 0.025);
    const next = clamp(targetProgressRef.current + stepDelta, 0.05, 0.95);
    targetProgressRef.current = next;
    velocityRef.current = clamp(stepDelta * 0.55, -0.014, 0.014);
    updateProgressBarDom(next);
  };

  const handleTouchEnd = () => {
    draggingRef.current = false;
    lastYRef.current = null;
  };

  // Desktop Mouse Drag-to-Ride (with 5px deadzone so 3D board clicks pass straight through)
  const handleMouseDown = (e) => {
    if (e.button !== 0 || selectedPolaroid) return;
    if (e.target.closest('button')) return;
    mouseDownRef.current = true;
    mouseDraggedDistRef.current = 0;
    lastYRef.current = e.clientY;
  };

  const handleMouseMove = (e) => {
    if (!mouseDownRef.current || lastYRef.current === null) return;
    const deltaY = lastYRef.current - e.clientY;
    mouseDraggedDistRef.current += Math.abs(deltaY);
    if (mouseDraggedDistRef.current < 5) return;

    if (autopilotRef.current) setAutopilot(false);
    draggingRef.current = true;
    if (!hasSwiped) setHasSwiped(true);
    lastYRef.current = e.clientY;

    const stepDelta = clamp(deltaY * 0.00045, -0.025, 0.025);
    const next = clamp(targetProgressRef.current + stepDelta, 0.05, 0.95);
    targetProgressRef.current = next;
    velocityRef.current = clamp(stepDelta * 0.5, -0.013, 0.013);
    updateProgressBarDom(next);
  };

  const handleMouseUp = () => {
    mouseDownRef.current = false;
    draggingRef.current = false;
    lastYRef.current = null;
  };

  // Mouse wheel & trackpad gesture
  const handleWheel = (e) => {
    if (selectedPolaroid) return;
    if (autopilotRef.current) setAutopilot(false);
    if (!hasSwiped) setHasSwiped(true);
    const stepDelta = clamp(e.deltaY * 0.00028, -0.025, 0.025);
    const next = clamp(targetProgressRef.current + stepDelta, 0.05, 0.95);
    targetProgressRef.current = next;
    velocityRef.current = clamp(stepDelta * 0.35, -0.012, 0.012);
    updateProgressBarDom(next);
  };

  const triggerHorn = useCallback(() => {
    setHornActive(true);
    tactileSfx.trainHorn();
    setTimeout(() => setHornActive(false), 650);
  }, []);

  // Keyboard ride & Polaroid shortcuts
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'Escape' && selectedPolaroid) {
        setSelectedPolaroid(null);
        return;
      }
      if (selectedPolaroid) return;

      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        setAutopilot(false);
        setHasSwiped(true);
        const next = clamp(targetProgressRef.current + 0.014, 0.05, 0.95);
        targetProgressRef.current = next;
        velocityRef.current = 0.005;
        updateProgressBarDom(next);
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        setAutopilot(false);
        setHasSwiped(true);
        const next = clamp(targetProgressRef.current - 0.014, 0.05, 0.95);
        targetProgressRef.current = next;
        velocityRef.current = -0.005;
        updateProgressBarDom(next);
      } else if (e.key === ' ') {
        e.preventDefault();
        if (stations.length > 0) setAutopilot((a) => !a);
      } else if (e.key === 'h' || e.key === 'H') {
        triggerHorn();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedPolaroid, stations.length, updateProgressBarDom, triggerHorn]);

  const jumpToStation = useCallback(
    (idx) => {
      if (!stations.length) return;
      setAutopilot(false);
      velocityRef.current = 0;
      const clampedIdx = clamp(idx, 0, stations.length - 1);
      const ratio = stations.length <= 1 ? 0 : clampedIdx / (stations.length - 1);
      const t = ratioToTrackT(ratio, stations.length);
      setActiveStationIdx(clampedIdx);
      targetProgressRef.current = t;
      updateProgressBarDom(t);
    },
    [stations.length, updateProgressBarDom]
  );

  // Realistic procedural steel rail-joint clack & coach rumble audio
  const toggleCoupeRadio = () => {
    if (audioEnabled) {
      railwayAudioRef.current?.stop();
      railwayAudioRef.current = null;
      setAudioEnabled(false);
    } else {
      const engine = createRailwayAmbience();
      if (engine) {
        railwayAudioRef.current = engine;
        setAudioEnabled(true);
      }
    }
  };

  useEffect(() => {
    return () => {
      railwayAudioRef.current?.stop();
      railwayAudioRef.current = null;
    };
  }, []);

  const openPolaroidCard = useCallback((st) => {
    if (mouseDraggedDistRef.current > 8) return;
    tactileSfx.paperFlip();
    triggerHaptic(20);
    setSelectedPolaroid(st);
    setPolaroidPhotoIdx(0);
    setPolaroidFlipped(false);
  }, []);

  const handleStationArrive = useCallback(() => {
    if (audioEnabled) {
      tactileSfx.stationBell();
    }
    triggerHaptic(15);
  }, [audioEnabled]);

  const currentStation = stations[activeStationIdx] || null;
  const polaroidAssets = (selectedPolaroid?.assets || []).filter((a) => a?.url);
  const activePolaroidAsset = polaroidAssets[polaroidPhotoIdx] || polaroidAssets[0] || null;

  if (fallback2DMode) {
    return (
      <PolaroidFallbackList
        stations={stations}
        onSwitchTo3D={() => setFallback2DMode(false)}
      />
    );
  }

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onWheel={handleWheel}
      className="relative h-[100dvh] w-full overflow-hidden touch-none select-none bg-[#05070B]"
    >
      <WebGLErrorBoundary stations={stations}>
        <Canvas
          shadows
          camera={{ position: [0, 2.2, 6], fov: 56, near: 0.1, far: 900 }}
          dpr={[1, 2]}
          gl={{
            antialias: true,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.08,
          }}
          onCreated={({ gl }) => {
            gl.domElement.addEventListener('webglcontextlost', (e) => {
              e.preventDefault();
              setFallback2DMode(true);
            });
          }}
        >
          <TrainScene3D
            stations={stations}
            trackBoards={trackBoards}
            targetProgressRef={targetProgressRef}
            currentProgressRef={currentProgressRef}
            cameraModeRef={cameraModeRef}
            onEffectiveModeChange={setEffectiveView}
            activeStationIdx={activeStationIdx}
            setActiveStationIdx={setActiveStationIdx}
            onOpenPolaroid={openPolaroidCard}
            amoledMode={theme === 'amoled' || themeMode === 'dark'}
            proximityGainRef={proximityGainRef}
            railwayAudioRef={railwayAudioRef}
            telemetryDomRef={telemetryDomRef}
            onStationArrive={handleStationArrive}
          />
        </Canvas>
      </WebGLErrorBoundary>

      {/* Subtle Cinematic Edge Vignette */}
      <div
        className="pointer-events-none absolute inset-0 z-[5]"
        style={{
          background:
            'radial-gradient(ellipse at center, transparent 58%, rgba(6, 5, 10, 0.42) 100%)',
        }}
      />

      {/* Clean Visual-First HUD Overlay */}
      <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between px-2.5 sm:px-5 vault-header-clearance vault-dock-clearance">
        {/* Top Controls: Camera View Switcher, Telemetry Pill & Active Station Badge */}
        <div className="flex items-center justify-between gap-1.5 w-full max-w-2xl mx-auto">
          <div className="flex items-center gap-1.5">
            <div className="liquid-glass-pill pointer-events-auto inline-flex items-center gap-0.5 sm:gap-1 rounded-full border border-white/15 bg-black/75 p-0.5 sm:p-1 backdrop-blur-xl">
              {CAMERA_MODES.map((mode) => {
                const active = cameraMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      tactileSfx.dockTick();
                      setCameraMode(mode);
                    }}
                    className={`rounded-full px-2 sm:px-2.5 py-1 text-[10px] font-semibold transition-all active:scale-95 ${
                      active
                        ? 'bg-gradient-to-r from-[#FF7B54] to-[#E11D48] text-white shadow'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {mode === 'AUTO' ? `Auto · ${effectiveView}` : mode}
                  </button>
                );
              })}
            </div>

            <div className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-black/65 px-3 py-1 backdrop-blur-xl">
              <Sparkles className="h-3 w-3 text-amber-300" />
              <span
                ref={telemetryDomRef}
                className="font-mono text-[10px] font-medium tracking-wide text-zinc-200"
              >
                Golden Dawn · 0 km/h
              </span>
            </div>
          </div>

          {currentStation && (
            <motion.button
              key={currentStation._id || activeStationIdx}
              type="button"
              onClick={() => openPolaroidCard(currentStation)}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="liquid-glass-pill pointer-events-auto flex items-center gap-1.5 rounded-full border border-white/15 bg-black/75 px-2.5 sm:px-3.5 py-1.5 backdrop-blur-xl hover:border-rose-400/50 transition-colors active:scale-95"
            >
              <span className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-rose-500/25 px-1.5 text-rose-300 text-[9px] font-bold">
                {activeStationIdx + 1}
              </span>
              <span className="text-[11px] sm:text-xs font-semibold text-white max-w-[105px] xs:max-w-[145px] sm:max-w-[190px] truncate">
                {currentStation.stationTitle}
              </span>
              <ImageIcon className="h-3 w-3 text-rose-300 shrink-0" />
            </motion.button>
          )}
        </div>

        {/* Empty state or Gentle One-time Ride Cue */}
        {stations.length === 0 ? (
          <div className="liquid-glass-pill mx-auto flex items-center gap-2 rounded-full border border-white/15 bg-black/75 px-4 py-2 text-xs font-medium text-amber-200 backdrop-blur-xl">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            <span>Timeline ready · Add your first memory station in Admin Studio</span>
          </div>
        ) : !hasSwiped ? (
          <div className="mx-auto flex items-center gap-1.5 rounded-full border border-white/15 bg-black/65 px-3.5 py-1.5 text-[11px] font-medium text-zinc-100 backdrop-blur-md animate-bounce shadow-lg">
            <ChevronUp className="h-3.5 w-3.5 text-rose-400" />
            <span>Swipe, scroll, or drag to ride the express</span>
          </div>
        ) : null}

        {/* Compact Locomotive Control Deck */}
        <div className="liquid-glass-pill pointer-events-auto mx-auto w-full max-w-md rounded-2xl border border-white/15 bg-black/80 px-3 py-1.5 backdrop-blur-2xl">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => jumpToStation(activeStationIdx - 1)}
                disabled={stations.length === 0 || activeStationIdx <= 0}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-30 transition-colors"
                aria-label="Previous stop"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  tactileSfx.dockTick();
                  setAutopilot((a) => !a);
                }}
                disabled={stations.length === 0}
                className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1 text-[11px] font-semibold transition-all active:scale-95 ${
                  autopilot
                    ? 'bg-gradient-to-r from-[#FF7B54] to-[#E11D48] text-white shadow-md shadow-rose-950/50'
                    : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                }`}
              >
                {autopilot ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                <span>{autopilot ? 'Pause' : 'Cruise'}</span>
              </button>

              <button
                type="button"
                onClick={() => jumpToStation(activeStationIdx + 1)}
                disabled={stations.length === 0 || activeStationIdx >= stations.length - 1}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-30 transition-colors"
                aria-label="Next stop"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={triggerHorn}
                className={`flex h-7 items-center gap-1 rounded-full px-2.5 text-[10px] font-semibold transition-all active:scale-90 ${
                  hornActive
                    ? 'bg-amber-400 text-black shadow-[0_0_14px_rgba(251,191,36,0.7)]'
                    : 'bg-white/10 text-amber-200 hover:bg-white/20'
                }`}
                title="Sound Express Horn (H)"
              >
                <Bell className="h-3 w-3" />
                <span className="hidden xs:inline">Horn</span>
              </button>

              <button
                type="button"
                onClick={toggleCoupeRadio}
                className={`flex h-7 items-center gap-1 rounded-full px-2.5 text-[10px] font-semibold transition-colors ${
                  audioEnabled
                    ? 'bg-rose-500/25 text-rose-200 border border-rose-400/40'
                    : 'bg-white/10 text-zinc-400 hover:text-zinc-200'
                }`}
                title="Realistic Rail Clack & Coach Ambience"
              >
                {audioEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">Rails</span>
              </button>

              <button
                type="button"
                onClick={() => setFallback2DMode(true)}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-zinc-300 hover:bg-white/20 hover:text-white transition-colors"
                title="2D Polaroid Album"
              >
                <Layers className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Slim Progress Track + Station Dots */}
          <div className="space-y-1.5">
            <div className="relative h-1 w-full overflow-hidden rounded-full bg-white/15">
              <div
                ref={progressBarRef}
                className="h-full rounded-full bg-gradient-to-r from-[#FF7B54] to-[#E11D48] transition-[width] duration-75"
                style={{ width: '0%' }}
              />
            </div>
            <div className="flex items-center justify-center gap-1.5 overflow-x-auto no-scrollbar">
              {stations.map((st, idx) => (
                <button
                  key={st._id || idx}
                  type="button"
                  onClick={() => jumpToStation(idx)}
                  aria-label={st.stationTitle || `Stop ${idx + 1}`}
                  className={`h-2 rounded-full transition-all ${
                    idx === activeStationIdx
                      ? 'w-5 bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.7)]'
                      : 'w-2 bg-white/25 hover:bg-white/50'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Physical Two-Sided Archival Polaroid Print & Postcard Flip Modal */}
      <AnimatePresence>
        {selectedPolaroid && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelectedPolaroid(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-xl"
            style={{ perspective: '1400px' }}
          >
            <motion.div
              initial={{ scale: 0.9, y: 20, rotateZ: -1.5 }}
              animate={{
                scale: 1,
                y: 0,
                rotateZ: polaroidFlipped ? 0.5 : -1,
                rotateY: polaroidFlipped ? 180 : 0,
              }}
              exit={{ scale: 0.92, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 250, damping: 24 }}
              onClick={(e) => {
                e.stopPropagation();
                tactileSfx.paperFlip();
                triggerHaptic(25);
                setPolaroidFlipped((f) => !f);
              }}
              className="relative w-full max-w-sm cursor-pointer select-none"
              style={{ transformStyle: 'preserve-3d' }}
            >
              {/* FRONT FACE: Authentic Instant Film Polaroid Print */}
              <div
                className="polaroid-paper-surface rounded-[14px] p-3.5 pb-5 text-stone-900"
                style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}
              >
                <div className="relative aspect-[4/4.2] w-full overflow-hidden rounded-[6px] bg-stone-900 shadow-inner">
                  {activePolaroidAsset?.url ? (
                    <img
                      src={optimizeCloudinaryUrl(activePolaroidAsset.url)}
                      alt={selectedPolaroid.stationTitle}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-rose-950 via-stone-900 to-amber-950 p-6 text-center">
                      <Heart className="h-10 w-10 text-rose-300/80 mb-2" />
                      <p className="font-serif text-lg italic text-rose-100">
                        {selectedPolaroid.stationTitle}
                      </p>
                    </div>
                  )}

                  {/* Subtle Glossy Emulsion Reflection Sheen */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-black/20 via-transparent to-white/20"
                  />

                  {/* Classic Amber Film Corner Date Stamp */}
                  <span className="absolute bottom-2.5 right-2.5 rounded bg-black/55 px-2 py-0.5 font-mono text-[10px] font-bold tracking-widest text-amber-300/95 backdrop-blur-sm">
                    {formatMilestoneStamp(selectedPolaroid.milestoneDate)}
                  </span>

                  {/* Multi-Photo Switcher Controls */}
                  {polaroidAssets.length > 1 && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute inset-x-2 top-2.5 flex items-center justify-between"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setPolaroidPhotoIdx(
                            (i) => (i - 1 + polaroidAssets.length) % polaroidAssets.length
                          )
                        }
                        aria-label="Previous photo"
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md hover:bg-black/80"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <span className="rounded-full bg-black/60 px-2.5 py-0.5 font-mono text-[10px] text-white backdrop-blur-md">
                        {polaroidPhotoIdx + 1} / {polaroidAssets.length}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPolaroidPhotoIdx((i) => (i + 1) % polaroidAssets.length)
                        }
                        aria-label="Next photo"
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md hover:bg-black/80"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Archival Polaroid Chin Margin */}
                <div className="mt-4 px-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="font-serif text-xl font-bold italic leading-snug text-stone-900 truncate">
                        {selectedPolaroid.stationTitle}
                      </h2>
                      {activePolaroidAsset?.caption && (
                        <p className="mt-1 text-xs leading-relaxed text-stone-600 line-clamp-2">
                          {activePolaroidAsset.caption}
                        </p>
                      )}
                    </div>
                    <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full border border-rose-300/70 bg-rose-50 px-2.5 py-1 text-[10px] font-semibold text-rose-800">
                      <RotateCw className="h-3 w-3" />
                      Note
                    </span>
                  </div>
                </div>
              </div>

              {/* BACK FACE: Ruled Vintage Railway Postcard & Secret Letter */}
              <div
                className="polaroid-postcard-back absolute inset-0 flex flex-col justify-between rounded-[14px] p-5 text-stone-900"
                style={{
                  transform: 'rotateY(180deg)',
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                }}
              >
                <div className="flex items-start justify-between border-b border-stone-300/80 pb-3">
                  <div>
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-rose-800">
                      CHRONOS EXPRESS // POSTMARK
                    </span>
                    <h3 className="mt-0.5 font-serif text-lg font-bold text-stone-900">
                      {selectedPolaroid.stationTitle}
                    </h3>
                    <span className="font-mono text-[10px] text-stone-500">
                      {formatMilestoneStamp(selectedPolaroid.milestoneDate)}
                    </span>
                  </div>

                  {/* Crimson Wax Seal Stamp */}
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-rose-800/40 bg-gradient-to-br from-rose-700 to-rose-900 text-rose-100 shadow-md">
                    <Heart className="h-4 w-4 fill-rose-200" />
                  </div>
                </div>

                <div className="my-auto overflow-y-auto py-3 pr-1 max-h-56">
                  <p className="font-serif text-base italic leading-[28px] text-stone-800">
                    &ldquo;
                    {selectedPolaroid.secretLetter ||
                      activePolaroidAsset?.caption ||
                      'Every kilometer along these rails holds a piece of our story.'}
                    &rdquo;
                  </p>
                </div>

                <div className="flex items-center justify-between border-t border-stone-300/80 pt-3 text-xs text-stone-500">
                  <span className="inline-flex items-center gap-1 font-medium text-stone-600">
                    <RotateCw className="h-3 w-3" />
                    Tap to flip photo
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedPolaroid(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-stone-900 px-3 py-1 text-[11px] font-semibold text-white hover:bg-stone-800"
                  >
                    <X className="h-3 w-3" />
                    Close
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default TrainTimelineCanvas;
