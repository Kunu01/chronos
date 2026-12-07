import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Music,
  ChevronDown,
  ChevronUp,
  Minimize2,
  GripVertical,
  Disc3,
} from 'lucide-react';
import { useMusic } from '../../contexts/MusicContext';
import { useDraggable } from '../../hooks/useDraggable';
import { tactileSfx } from '../../utils/tactileSfx';

const VaultMusicPlayer = () => {
  const {
    currentTrack,
    isPlaying,
    isMuted,
    volume,
    setVolume,
    togglePlay,
    playNext,
    playPrev,
    selectTrack,
    toggleMute,
    playlist,
    currentTrackIndex,
  } = useMusic();

  const [expanded, setExpanded] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const { containerRef, style, onPointerDown, wasDragged, reclamp } = useDraggable({
    initialRight: 12,
    initialTop: 56,
  });

  useEffect(() => {
    reclamp();
  }, [expanded, mobileExpanded, reclamp]);

  if (!currentTrack) return null;

  return (
    <div
      ref={containerRef}
      style={style}
      onPointerDown={onPointerDown}
      className="z-30 pointer-events-auto font-sans select-none max-w-[calc(100vw-16px)] cursor-grab active:cursor-grabbing"
    >
      {/* Mobile Compact Spinning Vinyl Pill (Draggable anywhere; tap to expand) */}
      <div className="sm:hidden">
        {!mobileExpanded ? (
          <motion.div
            role="button"
            tabIndex={0}
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => {
              if (!wasDragged()) {
                tactileSfx.dockTick();
                setMobileExpanded(true);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') setMobileExpanded(true);
            }}
            className="liquid-glass-pill flex items-center gap-2 rounded-full border border-rose-500/40 bg-neutral-950/90 px-2.5 py-1.5 text-rose-300 backdrop-blur-2xl"
            title="Drag to move or tap to expand"
          >
            <GripVertical className="h-3 w-3 text-neutral-500 shrink-0" />
            <div
              className={`relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/20 bg-gradient-to-br from-neutral-800 to-black shadow-inner ${
                isPlaying ? 'animate-vinyl-spin' : ''
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-gradient-to-br from-[#FF7B54] to-[#E11D48]" />
            </div>
            <span className="text-[11px] font-semibold text-white max-w-[105px] truncate">
              {currentTrack.title || 'Music'}
            </span>
            {isPlaying && (
              <div className="flex items-end justify-center gap-0.5 h-3 w-3 shrink-0">
                <span className="w-0.5 bg-rose-400 rounded-full animate-[pulse_0.6s_ease-in-out_infinite] h-2" />
                <span className="w-0.5 bg-rose-400 rounded-full animate-[pulse_0.9s_ease-in-out_infinite] h-3" />
                <span className="w-0.5 bg-rose-400 rounded-full animate-[pulse_0.5s_ease-in-out_infinite] h-1.5" />
              </div>
            )}
          </motion.div>
        ) : null}
      </div>

      {/* Full Turntable Player Card (Always on desktop, expandable on mobile) */}
      <div className={`${mobileExpanded ? 'block' : 'hidden sm:block'}`}>
        <motion.div
          initial={{ opacity: 0, y: -8, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          className="liquid-glass-pill rounded-2xl border border-white/15 bg-neutral-950/90 p-2 sm:p-2.5 backdrop-blur-2xl"
        >
          <div className="flex items-center gap-1.5 sm:gap-2">
            <GripVertical className="h-3.5 w-3.5 text-neutral-500 shrink-0" />

            {/* Tactile Spinning Vinyl Disc + Play/Pause Trigger */}
            <button
              type="button"
              onClick={() => {
                tactileSfx.dockTick();
                togglePlay();
              }}
              className="group relative flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-gradient-to-br from-zinc-800 via-zinc-950 to-black shadow-lg active:scale-95 transition-transform"
              title={isPlaying ? 'Pause Background Music' : 'Play Background Music'}
            >
              <div
                className={`absolute inset-0.5 rounded-full border border-white/10 bg-[radial-gradient(circle_at_center,#e11d48_0%,#e11d48_24%,#18181b_26%,#27272a_44%,#09090b_47%,#18181b_68%,#09090b_100%)] ${
                  isPlaying ? 'animate-vinyl-spin' : ''
                }`}
              />
              <span className="relative z-10 flex h-5 w-5 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-xs opacity-90 group-hover:opacity-100">
                {isPlaying ? (
                  <Pause className="h-2.5 w-2.5 text-rose-300" />
                ) : (
                  <Play className="h-2.5 w-2.5 fill-rose-300 text-rose-300 ml-0.5" />
                )}
              </span>
            </button>

            {/* Track Info */}
            <div
              className="flex flex-col cursor-pointer min-w-0 max-w-[125px] xs:max-w-[155px] sm:max-w-[195px]"
              onClick={() => setExpanded((e) => !e)}
            >
              <div className="flex items-center gap-1.5">
                <span className="text-[9px] font-mono uppercase tracking-widest text-rose-400 font-semibold truncate">
                  {isPlaying ? 'VINYL ON AIR' : 'VAULT TURNTABLE'}
                </span>
                <span className="text-[9px] font-mono text-neutral-500">
                  {currentTrackIndex + 1}/{playlist.length}
                </span>
              </div>
              <span className="text-xs font-semibold text-white truncate leading-tight">
                {currentTrack.title || 'Soft Tune'}
              </span>
              {currentTrack.artist && (
                <span className="text-[10px] text-neutral-400 truncate leading-tight">
                  {currentTrack.artist}
                </span>
              )}
            </div>

            {/* Quick Transport Actions */}
            <div className="flex items-center gap-1">
              {playlist.length > 1 && (
                <button
                  type="button"
                  onClick={playPrev}
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/5 bg-white/5 text-neutral-300 transition hover:bg-white/10 hover:text-white"
                  title="Previous Track"
                >
                  <SkipBack className="h-3.5 w-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={playNext}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/5 bg-white/5 text-neutral-300 transition hover:bg-white/10 hover:text-white"
                title="Next Track"
              >
                <SkipForward className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={toggleMute}
                className={`flex h-7 w-7 items-center justify-center rounded-lg border border-white/5 bg-white/5 transition ${
                  isMuted ? 'text-rose-400 bg-rose-500/10' : 'text-neutral-300 hover:text-white hover:bg-white/10'
                }`}
                title={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>

              <button
                type="button"
                onClick={() => setExpanded((e) => !e)}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-neutral-400 hover:text-white"
                title="Toggle playlist & volume drawer"
              >
                {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileExpanded(false);
                  setExpanded(false);
                }}
                className="sm:hidden flex h-7 w-7 items-center justify-center rounded-lg text-neutral-400 hover:text-rose-300 active:scale-90"
                title="Minimize player"
              >
                <Minimize2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Expanded Queue + Tactile Volume Fader Drawer */}
          <AnimatePresence>
            {expanded && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                onPointerDown={(e) => e.stopPropagation()}
                className="mt-2.5 border-t border-white/10 pt-2.5 text-xs cursor-default"
              >
                {/* Smooth Volume Fader */}
                <div className="mb-2.5 flex items-center gap-2 rounded-xl bg-white/[0.04] px-2.5 py-1.5 border border-white/5">
                  <Volume2 className="h-3.5 w-3.5 text-rose-300 shrink-0" />
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => {
                      if (isMuted) toggleMute();
                      setVolume(parseFloat(e.target.value));
                    }}
                    aria-label="Music volume"
                    className="h-1 flex-1 accent-rose-500 cursor-pointer"
                  />
                  <span className="font-mono text-[10px] text-neutral-400 w-7 text-right">
                    {isMuted ? '0%' : `${Math.round(volume * 100)}%`}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-neutral-400 mb-1.5">
                  <span className="flex items-center gap-1">
                    <Disc3 className="h-3 w-3 text-rose-400" />
                    <span>Vault Records ({playlist.length})</span>
                  </span>
                  <span className="text-neutral-500">Tap to Spin</span>
                </div>
                <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                  {playlist.map((track, idx) => {
                    const active = idx === currentTrackIndex;
                    return (
                      <button
                        key={track._id || idx}
                        type="button"
                        onClick={() => {
                          tactileSfx.dockTick();
                          selectTrack(idx);
                        }}
                        className={`flex w-full items-center justify-between p-1.5 rounded-lg border text-left transition ${
                          active
                            ? 'border-rose-500/40 bg-rose-500/15 text-rose-200 font-semibold'
                            : 'border-white/5 bg-white/[0.03] text-neutral-300 hover:text-white hover:bg-white/10'
                        }`}
                      >
                        <span className="truncate max-w-[185px]">
                          {idx + 1}. {track.title}
                        </span>
                        {active && isPlaying ? (
                          <div className="flex items-end gap-0.5 h-3 shrink-0">
                            <span className="w-0.5 bg-rose-400 rounded-full animate-[pulse_0.6s_ease-in-out_infinite] h-2" />
                            <span className="w-0.5 bg-rose-400 rounded-full animate-[pulse_0.9s_ease-in-out_infinite] h-3" />
                            <span className="w-0.5 bg-rose-400 rounded-full animate-[pulse_0.5s_ease-in-out_infinite] h-1.5" />
                          </div>
                        ) : (
                          <Music className="h-3 w-3 text-neutral-500 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>
    </div>
  );
};

export default VaultMusicPlayer;
