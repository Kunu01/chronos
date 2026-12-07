import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Flame, MessageCircleHeart, Sparkles, RotateCw, Send, Gift } from 'lucide-react';
import { arcadeSfx } from './arcadeAudio';
import { tactileSfx, triggerHaptic } from '../../utils/tactileSfx';

const CARDS = {
  truth: [
    'What was the very first detail you noticed about me?',
    'Which memory of us still makes you smile randomly during the day?',
    'What is a secret bucket-list date you want us to go on this year?',
    'When did you realize I meant something truly special to you?',
    'What outfit of mine is secretly your absolute favorite?',
    'What silly habit of mine do you secretly find adorable?',
    'If we could teleport anywhere tonight for 24 hours, where are we going?',
    'What song immediately reminds you of us whenever it plays?',
    'What is one thing I do that instantly calms you down?',
    'What was going through your mind during our very first long talk?',
    'If our story was a movie, what would the title be?',
    'What is a compliment you think about me often but forget to say out loud?',
  ],
  dare: [
    'Switch to Chat and send a 6-second voice note in your most dramatic movie trailer voice!',
    'Send 3 emojis in a row that describe how you feel about me right now — no words allowed!',
    'Do your cutest exaggerated smile on Video Call (or send a voice giggle) for 5 seconds!',
    'Speak exclusively in rhymes for the next 60 seconds!',
    'Hum a romantic song and let your partner guess it within 15 seconds!',
    'Give me a nickname we have never used before — and use it for the next 5 minutes!',
    'Tell me a 20-second bedtime story starring the two of us on a luxury train!',
    'Tap the Heartbeat Pulse button in the Dynamic Island 3 times in a secret rhythm!',
    'Describe your favorite dish on CraveBook like a 5-star Michelin chef!',
    'Make your partner laugh within 20 seconds using any joke or funny impression!',
  ],
  spark: [
    'Name 3 little things you genuinely appreciate about your partner right now.',
    'Plan our next cozy movie night in 30 seconds: pick the snack, drink, and vibe!',
    'Share one promise or wish you hold for our future together.',
    'Describe your favorite photo of us and why that day felt magic.',
    'Tell your partner one reason you are proud of them lately.',
    'Close your eyes for 5 seconds, think of a happy moment together, and describe it!',
    'Pick a future "Memory Station" title we haven’t lived yet but definitely will!',
    'Rate your current happiness being here together from 10 to 100!',
  ],
};

const WHEEL_SEGMENTS = [
  { label: 'HER TURN', target: 'HER', color: '#E11D48' },
  { label: 'HIS TURN', target: 'HIM', color: '#0284C7' },
  { label: 'BOTH ANSWER!', target: 'BOTH', color: '#D97706' },
  { label: 'HER TURN', target: 'HER', color: '#BE123C' },
  { label: 'HIS TURN', target: 'HIM', color: '#0369A1' },
  { label: 'DEALER PICK', target: 'BOTH', color: '#7C3AED' },
];

const TruthDareWheelGame = ({ playMode, role, socket, resetNonce, onHudUpdate }) => {
  const isDuo = playMode === 'duo';
  const myShort = role === 'PARTNER_HER' ? 'HER' : 'HIM';
  const partnerLabel = myShort === 'HER' ? 'HIM' : 'HER';

  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [selectedTarget, setSelectedTarget] = useState(null); // 'HER' | 'HIM' | 'BOTH'
  const [activeCard, setActiveCard] = useState(null); // { kind, text, customBy }
  const [sparksCompleted, setSparksCompleted] = useState(0);
  const [customDraft, setCustomDraft] = useState('');
  const [showCustomComposer, setShowCustomComposer] = useState(false);

  const spinTimerRef = useRef(null);
  const tickIntervalRef = useRef(null);

  useEffect(() => {
    onHudUpdate?.(
      `SPARKS COMPLETED: ${sparksCompleted} ✨  •  ${
        selectedTarget ? `SPOTLIGHT: ${selectedTarget}` : 'SPIN THE BOTTLE WHEEL'
      }`
    );
  }, [sparksCompleted, selectedTarget, onHudUpdate]);

  useEffect(() => {
    setRotation(0);
    setSpinning(false);
    setSelectedTarget(null);
    setActiveCard(null);
    setSparksCompleted(0);
    return () => {
      clearTimeout(spinTimerRef.current);
      clearInterval(tickIntervalRef.current);
    };
  }, [playMode, resetNonce]);

  const executeSpin = useCallback((extraDeg, segIdx) => {
    clearTimeout(spinTimerRef.current);
    clearInterval(tickIntervalRef.current);

    setSpinning(true);
    setActiveCard(null);
    setSelectedTarget(null);

    setRotation((prev) => prev + extraDeg);

    let ticks = 0;
    tickIntervalRef.current = setInterval(() => {
      ticks += 1;
      if (ticks < 14) {
        arcadeSfx.wall();
      }
    }, 145);

    spinTimerRef.current = setTimeout(() => {
      clearInterval(tickIntervalRef.current);
      const seg = WHEEL_SEGMENTS[segIdx % WHEEL_SEGMENTS.length];
      setSpinning(false);
      setSelectedTarget(seg.target);
      arcadeSfx.pearl();
      triggerHaptic([30, 40, 60]);
    }, 2250);
  }, []);

  // Listen to Duo partner wheel spins & card draws
  useEffect(() => {
    if (!socket || !isDuo) return undefined;
    const onEvent = (payload) => {
      if (payload?.gameId !== 'truth-dare-wheel') return;
      if (payload.type === 'spin') {
        executeSpin(Number(payload.extraDeg || 1440), Number(payload.segIdx || 0));
      } else if (payload.type === 'card') {
        tactileSfx.paperFlip();
        setActiveCard({
          kind: payload.kind || 'truth',
          text: payload.text || '',
          customBy: payload.customBy || null,
        });
      } else if (payload.type === 'done') {
        arcadeSfx.goal();
        setSparksCompleted((c) => c + 1);
        setActiveCard(null);
        setSelectedTarget(null);
      }
    };
    socket.on('arcade:event', onEvent);
    return () => socket.off('arcade:event', onEvent);
  }, [socket, isDuo, executeSpin]);

  const handleSpinTap = () => {
    if (spinning) return;
    const segIdx = Math.floor(Math.random() * WHEEL_SEGMENTS.length);
    // Align pointer at top to chosen segment with 4-6 full spins
    const segAngle = 360 / WHEEL_SEGMENTS.length;
    const jitter = (Math.random() - 0.5) * (segAngle * 0.55);
    const fullSpins = (4 + Math.floor(Math.random() * 2)) * 360;
    const targetOffset = 360 - (segIdx * segAngle + segAngle / 2) + jitter;
    const currentMod = ((rotation % 360) + 360) % 360;
    const extraDeg = fullSpins + ((targetOffset - currentMod + 360) % 360);

    executeSpin(extraDeg, segIdx);
    if (isDuo && socket) {
      socket.emit('arcade:event', {
        gameId: 'truth-dare-wheel',
        type: 'spin',
        extraDeg,
        segIdx,
      });
    }
  };

  const drawCategoryCard = (kind) => {
    tactileSfx.paperFlip();
    triggerHaptic(20);
    const list = CARDS[kind] || CARDS.truth;
    const text = list[Math.floor(Math.random() * list.length)];
    const card = { kind, text, customBy: null };
    setActiveCard(card);
    if (isDuo && socket) {
      socket.emit('arcade:event', {
        gameId: 'truth-dare-wheel',
        type: 'card',
        ...card,
      });
    }
  };

  const handleSendCustomCard = (e) => {
    e.preventDefault();
    const trimmed = customDraft.trim();
    if (!trimmed) return;
    tactileSfx.paperFlip();
    const card = {
      kind: 'custom',
      text: trimmed,
      customBy: myShort,
    };
    setActiveCard(card);
    setCustomDraft('');
    setShowCustomComposer(false);
    if (isDuo && socket) {
      socket.emit('arcade:event', {
        gameId: 'truth-dare-wheel',
        type: 'card',
        ...card,
      });
    }
  };

  const handleCompleteCard = () => {
    arcadeSfx.goal();
    triggerHaptic([25, 45]);
    setSparksCompleted((c) => c + 1);
    setActiveCard(null);
    setSelectedTarget(null);
    if (isDuo && socket) {
      socket.emit('arcade:event', {
        gameId: 'truth-dare-wheel',
        type: 'done',
      });
    }
  };

  return (
    <div className="flex h-full w-full max-w-lg flex-col items-center justify-between p-2 sm:p-4 select-none overflow-y-auto no-scrollbar">
      {/* Top Bar: Surprise Custom Card Trigger */}
      <div className="flex w-full items-center justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-widest text-rose-300">
          {isDuo ? `COUPLE ROULETTE • ${myShort} & ${partnerLabel}` : 'COUPLE ROULETTE'}
        </span>
        <button
          type="button"
          onClick={() => setShowCustomComposer((s) => !s)}
          className="inline-flex items-center gap-1 rounded-full border border-fuchsia-400/35 bg-fuchsia-500/15 px-2.5 py-1 text-[10px] font-semibold text-fuchsia-200 hover:bg-fuchsia-500/25"
        >
          <Gift className="h-3 w-3" />
          {showCustomComposer ? 'Close Custom' : 'Write Secret Dare'}
        </button>
      </div>

      {showCustomComposer && (
        <form
          onSubmit={handleSendCustomCard}
          className="my-1.5 flex w-full items-center gap-1.5 rounded-2xl border border-fuchsia-400/30 bg-zinc-900/95 p-2"
        >
          <input
            type="text"
            value={customDraft}
            onChange={(e) => setCustomDraft(e.target.value)}
            placeholder={`Type a custom Truth or cute Dare for ${partnerLabel}...`}
            maxLength={160}
            className="flex-1 bg-transparent px-2 text-xs text-white placeholder-zinc-400 focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-xl bg-fuchsia-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-fuchsia-500"
          >
            <Send className="h-3 w-3" />
            Deal
          </button>
        </form>
      )}

      {/* Center Stage: Either Spinning Neon Wheel OR Drawn Prompt Card */}
      {!activeCard ? (
        <div className="my-auto flex flex-col items-center gap-3 py-1">
          {/* Wheel Container with Gold Pointer */}
          <div className="relative flex items-center justify-center">
            {/* Top Pointer Triangle */}
            <div className="absolute -top-2.5 z-20 h-0 w-0 border-l-[9px] border-r-[9px] border-t-[16px] border-l-transparent border-r-transparent border-t-amber-300 drop-shadow-[0_2px_8px_rgba(251,191,36,0.9)]" />

            <div
              onClick={handleSpinTap}
              style={{
                transform: `rotate(${rotation}deg)`,
                transition: spinning
                  ? 'transform 2.2s cubic-bezier(0.15, 0.88, 0.22, 1)'
                  : 'none',
                background: `conic-gradient(
                  #E11D48 0deg 60deg,
                  #0284C7 60deg 120deg,
                  #D97706 120deg 180deg,
                  #9F1239 180deg 240deg,
                  #0369A1 240deg 300deg,
                  #7C3AED 300deg 360deg
                )`,
              }}
              className="relative h-44 w-44 sm:h-52 sm:w-52 cursor-pointer rounded-full border-4 border-white/25 shadow-[0_0_40px_rgba(225,29,72,0.35)]"
            >
              {WHEEL_SEGMENTS.map((seg, i) => {
                const angle = i * 60 + 30;
                return (
                  <div
                    key={i}
                    style={{
                      transform: `rotate(${angle}deg) translateY(-62px)`,
                    }}
                    className="pointer-events-none absolute inset-0 flex items-center justify-center"
                  >
                    <span className="rounded bg-black/45 px-1.5 py-0.5 font-mono text-[8px] font-bold tracking-wider text-white">
                      {seg.target}
                    </span>
                  </div>
                );
              })}

              {/* Center Hub Button */}
              <div className="absolute inset-0 m-auto flex h-14 w-14 items-center justify-center rounded-full border-2 border-amber-300/70 bg-zinc-950 text-[10px] font-bold uppercase tracking-wider text-amber-200 shadow-xl">
                {spinning ? '...' : 'SPIN'}
              </div>
            </div>
          </div>

          {/* Deck Choice Buttons once wheel lands (or instant draw anytime) */}
          <div className="text-center space-y-2">
            <p className="font-mono text-xs font-bold uppercase tracking-wider text-white">
              {spinning
                ? 'SPINNING THE WHEEL...'
                : selectedTarget
                ? `🎯 LANDED ON ${selectedTarget}! PICK A CARD:`
                : 'TAP WHEEL TO SPIN — OR DRAW A CARD'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled={spinning}
                onClick={() => drawCategoryCard('truth')}
                className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-3.5 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25 active:scale-95 disabled:opacity-40"
              >
                <MessageCircleHeart className="h-3.5 w-3.5" />
                Truth
              </button>
              <button
                type="button"
                disabled={spinning}
                onClick={() => drawCategoryCard('dare')}
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/20 px-3.5 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/30 active:scale-95 disabled:opacity-40"
              >
                <Flame className="h-3.5 w-3.5" />
                Cute Dare
              </button>
              <button
                type="button"
                disabled={spinning}
                onClick={() => drawCategoryCard('spark')}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/20 px-3.5 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/30 active:scale-95 disabled:opacity-40"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Sweet Spark
              </button>
            </div>
          </div>
        </div>
      ) : (
        <AnimatePresence mode="wait">
          <motion.div
            key={activeCard.text}
            initial={{ rotateY: 90, opacity: 0, scale: 0.92 }}
            animate={{ rotateY: 0, opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.92 }}
            transition={{ type: 'spring', stiffness: 260, damping: 22 }}
            className="my-auto flex w-full flex-col justify-between gap-4 rounded-3xl border border-amber-300/35 bg-gradient-to-br from-[#1E1424] via-[#130E1A] to-[#0B0910] p-5 sm:p-6 text-center shadow-2xl"
          >
            <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-widest">
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-bold text-amber-300">
                {activeCard.kind === 'custom'
                  ? `SECRET CARD FROM ${activeCard.customBy || 'PARTNER'}`
                  : `${activeCard.kind.toUpperCase()} CARD`}
              </span>
              {selectedTarget && (
                <span className="text-rose-300 font-bold">FOR: {selectedTarget}</span>
              )}
            </div>

            <p className="font-serif text-lg sm:text-2xl italic leading-relaxed text-white py-3">
              &ldquo;{activeCard.text}&rdquo;
            </p>

            <div className="flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  drawCategoryCard(activeCard.kind === 'custom' ? 'spark' : activeCard.kind)
                }
                className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/10"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Redraw
              </button>
              <button
                type="button"
                onClick={handleCompleteCard}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#FF7B54] to-[#E11D48] px-5 py-2 text-xs font-bold text-white shadow-lg active:scale-95"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Completed! +1 Spark
              </button>
            </div>
          </motion.div>
        </AnimatePresence>
      )}

      <div className="text-[10px] text-zinc-500 text-center">
        Tip: Turn on Audio Call or Floating Video PiP while playing for instant live laughs!
      </div>
    </div>
  );
};

export default TruthDareWheelGame;
