import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Heart, Sparkles, Flame, RefreshCw, CheckCircle2 } from 'lucide-react';
import { arcadeSfx } from './arcadeAudio';
import { tactileSfx, triggerHaptic } from '../../utils/tactileSfx';

const DECKS = {
  all: 'All Vibes',
  cozy: 'Cozy & Sweet',
  adventure: 'Food & Escapes',
  playful: 'Playful Us',
};

const PROMPTS = [
  // Cozy & Sweet
  { id: 'c1', deck: 'cozy', q: 'Perfect rainy evening together?', a: 'Blanket + Movie Marathon 🎬', b: 'Long Drive + Cutting Chai ☕' },
  { id: 'c2', deck: 'cozy', q: 'Best kind of hug?', a: 'Tight Bear Hug 🤗', b: 'Surprise Back Hug 💞' },
  { id: 'c3', deck: 'cozy', q: 'Ideal Sunday morning?', a: 'Sleep in till Noon 😴', b: 'Sunrise Walk & Breakfast 🌅' },
  { id: 'c4', deck: 'cozy', q: 'Love language that hits hardest?', a: 'Deep Late-Night Talks 🌙', b: 'Random Little Surprises 🎁' },
  { id: 'c5', deck: 'cozy', q: 'Best background vibe for us?', a: 'Soft Lo-Fi & Rain Sounds 🌧️', b: '90s / Indie Love Songs 🎶' },
  { id: 'c6', deck: 'cozy', q: 'Stargazing spot?', a: 'Rooftop with Fairy Lights ✨', b: 'Quiet Beach at Midnight 🌊' },
  { id: 'c7', deck: 'cozy', q: 'Best memory keepsake?', a: 'Printed Polaroid Photos 📸', b: 'Handwritten Secret Letters 💌' },
  { id: 'c8', deck: 'cozy', q: 'Cold winter night pick?', a: 'Hot Chocolate by a Fire 🔥', b: 'Cuddled Under One Giant Quilt 🧸' },

  // Food & Escapes
  { id: 'a1', deck: 'adventure', q: 'Dream couple vacation right now?', a: 'Snowy Mountain Cabin 🏔️', b: 'Tropical Island Villa 🏝️' },
  { id: 'a2', deck: 'adventure', q: 'Midnight craving winner?', a: 'Spicy Maggi / Noodles 🍜', b: 'Chocolate Brownie & Ice Cream 🍨' },
  { id: 'a3', deck: 'adventure', q: 'How are we traveling?', a: 'Scenic Window-Seat Train 🚂', b: 'Spontaneous Road Trip 🚗' },
  { id: 'a4', deck: 'adventure', q: 'Dinner date vibe?', a: 'Candlelit Rooftop Dinner 🕯️', b: 'Street Food Hopping Together 🌮' },
  { id: 'a5', deck: 'adventure', q: 'Dessert sharing rule?', a: 'Share One Spoon & One Plate 🍰', b: 'Order Two Different & Taste Both 🍮' },
  { id: 'a6', deck: 'adventure', q: 'Theme park date?', a: 'Scariest Rollercoaster Front Row 🎢', b: 'Ferris Wheel at Sunset + Cotton Candy 🎡' },
  { id: 'a7', deck: 'adventure', q: 'Weekend spontaneous plan?', a: 'Cook a Fancy New Recipe Together 👨‍🍳', b: 'Pack a Bag & Explore a New Town 🧭' },
  { id: 'a8', deck: 'adventure', q: 'Morning beverage ritual?', a: 'Adrak Elaichi Chai 🫖', b: 'Iced / Frothy Coffee ☕' },

  // Playful Us
  { id: 'p1', deck: 'playful', q: 'Who falls asleep first during a movie?', a: 'Definitely Her 😴', b: 'Definitely Him 💤' },
  { id: 'p2', deck: 'playful', q: 'Who takes longer to get ready?', a: 'Her (Perfection Takes Time!) 💅', b: 'Him (Last-Minute Rush!) ⌚' },
  { id: 'p3', deck: 'playful', q: 'Who is the bigger foodie?', a: 'Her 🍕', b: 'Him 🍔' },
  { id: 'p4', deck: 'playful', q: 'Who breaks silence first after a silly sulk?', a: 'Her 🥰', b: 'Him 😘' },
  { id: 'p5', deck: 'playful', q: 'Who steals more blanket at night?', a: 'Her 🛌', b: 'Him  blanket-bandit 😅' },
  { id: 'p6', deck: 'playful', q: 'Who laughs at their own jokes more?', a: 'Her 😂', b: 'Him 🤣' },
  { id: 'p7', deck: 'playful', q: 'Who is more dramatic when hungry?', a: 'Her 😤', b: 'Him 🥺' },
  { id: 'p8', deck: 'playful', q: 'Who would survive better on a deserted island?', a: 'Her 🏝️', b: 'Him 🥥' },
];

const TelepathyGame = ({ playMode, role, socket, peerCount, resetNonce, onHudUpdate }) => {
  const isDuo = playMode === 'duo';
  const partnerLabel = role === 'PARTNER_HER' ? 'HIM' : 'HER';

  const [deck, setDeck] = useState('all');
  const [promptIndex, setPromptIndex] = useState(0);
  const [myChoice, setMyChoice] = useState(null); // 'A' | 'B'
  const [partnerChoice, setPartnerChoice] = useState(null); // 'A' | 'B'
  const [matches, setMatches] = useState(0);
  const [roundsPlayed, setRoundsPlayed] = useState(0);
  const [streak, setStreak] = useState(0);

  const scoredRoundRef = useRef(-1);
  const aiTimerRef = useRef(null);

  const filteredPrompts = PROMPTS.filter((p) => deck === 'all' || p.deck === deck);
  const currentPrompt = filteredPrompts[promptIndex % filteredPrompts.length] || PROMPTS[0];
  const bothPicked = Boolean(myChoice && partnerChoice);
  const isMatch = bothPicked && myChoice === partnerChoice;

  const syncPercent =
    roundsPlayed > 0 ? Math.round((matches / roundsPlayed) * 100) : 100;

  useEffect(() => {
    const modeTag = isDuo ? `WITH ${partnerLabel}` : 'VIBE AI';
    onHudUpdate?.(
      `SYNC: ${syncPercent}% (${matches}/${roundsPlayed})  •  STREAK: ${streak}🔥  •  ${modeTag}`
    );
  }, [syncPercent, matches, roundsPlayed, streak, isDuo, partnerLabel, onHudUpdate]);

  const resetAll = useCallback((nextDeck = 'all', startIdx = 0) => {
    clearTimeout(aiTimerRef.current);
    setDeck(nextDeck);
    setPromptIndex(startIdx);
    setMyChoice(null);
    setPartnerChoice(null);
    setMatches(0);
    setRoundsPlayed(0);
    setStreak(0);
    scoredRoundRef.current = -1;
  }, []);

  useEffect(() => {
    resetAll('all', 0);
    return () => clearTimeout(aiTimerRef.current);
  }, [playMode, resetNonce, resetAll]);

  // Score the round once both picks arrive
  useEffect(() => {
    if (!bothPicked) return;
    if (scoredRoundRef.current === promptIndex) return;
    scoredRoundRef.current = promptIndex;

    const matched = myChoice === partnerChoice;
    setRoundsPlayed((r) => r + 1);
    if (matched) {
      setMatches((m) => m + 1);
      setStreak((s) => s + 1);
      arcadeSfx.win();
      tactileSfx.heartbeat();
      triggerHaptic([35, 50, 70]);
    } else {
      setStreak(0);
      arcadeSfx.pearl();
      triggerHaptic(30);
    }
  }, [bothPicked, myChoice, partnerChoice, promptIndex]);

  // Listen to Partner Duo events
  useEffect(() => {
    if (!socket || !isDuo) return undefined;
    const onEvent = (payload) => {
      if (payload?.gameId !== 'telepathy-sync') return;
      if (payload.type === 'pick' && payload.promptId === currentPrompt.id) {
        setPartnerChoice(payload.choice === 'B' ? 'B' : 'A');
      } else if (payload.type === 'next') {
        scoredRoundRef.current = -1;
        setMyChoice(null);
        setPartnerChoice(null);
        if (payload.deck) setDeck(payload.deck);
        if (typeof payload.nextIdx === 'number') setPromptIndex(payload.nextIdx);
      } else if (payload.type === 'deck') {
        scoredRoundRef.current = -1;
        setDeck(payload.deck || 'all');
        setPromptIndex(0);
        setMyChoice(null);
        setPartnerChoice(null);
      }
    };
    socket.on('arcade:event', onEvent);
    return () => socket.off('arcade:event', onEvent);
  }, [socket, isDuo, currentPrompt.id]);

  const handleChoose = (choice) => {
    if (myChoice) return;
    tactileSfx.dockTick();
    triggerHaptic(20);
    setMyChoice(choice);

    if (isDuo && socket) {
      socket.emit('arcade:event', {
        gameId: 'telepathy-sync',
        type: 'pick',
        promptId: currentPrompt.id,
        choice,
      });
    } else if (!isDuo) {
      clearTimeout(aiTimerRef.current);
      aiTimerRef.current = setTimeout(() => {
        // Playful sympathetic AI (65% chance to think alike so solo practice feels warm & fun)
        const same = Math.random() < 0.65;
        setPartnerChoice(same ? choice : choice === 'A' ? 'B' : 'A');
      }, 420);
    }
  };

  const handleNextQuestion = () => {
    tactileSfx.paperFlip();
    const nextIdx = (promptIndex + 1) % filteredPrompts.length;
    scoredRoundRef.current = -1;
    setMyChoice(null);
    setPartnerChoice(null);
    setPromptIndex(nextIdx);
    if (isDuo && socket) {
      socket.emit('arcade:event', {
        gameId: 'telepathy-sync',
        type: 'next',
        deck,
        nextIdx,
      });
    }
  };

  const handleChangeDeck = (nextDeck) => {
    tactileSfx.dockTick();
    scoredRoundRef.current = -1;
    setDeck(nextDeck);
    setPromptIndex(0);
    setMyChoice(null);
    setPartnerChoice(null);
    if (isDuo && socket) {
      socket.emit('arcade:event', {
        gameId: 'telepathy-sync',
        type: 'deck',
        deck: nextDeck,
      });
    }
  };

  return (
    <div className="flex h-full w-full max-w-lg flex-col justify-between p-2 sm:p-4 select-none overflow-y-auto no-scrollbar">
      {/* Top Deck Switcher + Sync Meter */}
      <div className="space-y-2">
        <div className="flex items-center justify-center gap-1.5 flex-wrap">
          {Object.entries(DECKS).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => handleChangeDeck(key)}
              className={`rounded-full px-2.5 py-1 text-[10px] font-semibold transition-all ${
                deck === key
                  ? 'bg-gradient-to-r from-[#FF7B54] to-[#E11D48] text-white shadow'
                  : 'bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Compatibility Progress Bar */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2">
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="inline-flex items-center gap-1 font-semibold text-rose-300">
              <Heart className="h-3.5 w-3.5 fill-rose-400 text-rose-400" />
              Telepathy Wavelength
            </span>
            <span className="font-mono font-bold text-white">
              {roundsPlayed === 0 ? 'READY' : `${syncPercent}% IN SYNC`}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              style={{ width: `${roundsPlayed === 0 ? 50 : syncPercent}%` }}
              className="h-full rounded-full bg-gradient-to-r from-amber-400 via-rose-500 to-fuchsia-500 transition-all duration-500"
            />
          </div>
        </div>
      </div>

      {/* Center Question Card */}
      <AnimatePresence mode="wait">
        <motion.div
          key={currentPrompt.id}
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -12, scale: 0.98 }}
          transition={{ duration: 0.2 }}
          className="my-2 flex flex-col gap-3 rounded-3xl border border-rose-400/25 bg-gradient-to-b from-[#1B1320] to-[#0E0B14] p-4 sm:p-6 shadow-2xl"
        >
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-widest text-rose-300/80">
            <span>CARD #{(promptIndex % filteredPrompts.length) + 1}</span>
            <span className="inline-flex items-center gap-1">
              <Flame className="h-3 w-3 text-amber-400" />
              Streak {streak}
            </span>
          </div>

          <h3 className="font-serif text-lg sm:text-2xl font-bold italic leading-snug text-white text-center py-1">
            &ldquo;{currentPrompt.q}&rdquo;
          </h3>

          {/* Two Secret Choice Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {[
              { code: 'A', text: currentPrompt.a },
              { code: 'B', text: currentPrompt.b },
            ].map((opt) => {
              const iPicked = myChoice === opt.code;
              const theyPicked = bothPicked && partnerChoice === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  disabled={Boolean(myChoice)}
                  onClick={() => handleChoose(opt.code)}
                  className={`relative flex flex-col items-center justify-center gap-1.5 rounded-2xl border p-3.5 sm:p-4 text-center transition-all active:scale-95 ${
                    bothPicked && iPicked && theyPicked
                      ? 'border-emerald-400 bg-emerald-500/20 text-white shadow-[0_0_24px_rgba(52,211,153,0.35)]'
                      : iPicked
                      ? 'border-rose-400 bg-rose-500/20 text-white shadow-[0_0_18px_rgba(244,63,94,0.3)]'
                      : theyPicked
                      ? 'border-cyan-400 bg-cyan-500/15 text-white'
                      : 'border-white/12 bg-white/[0.04] text-zinc-100 hover:border-rose-400/50 hover:bg-white/[0.08]'
                  }`}
                >
                  <span className="text-xs sm:text-sm font-semibold leading-snug">
                    {opt.text}
                  </span>

                  {bothPicked && (iPicked || theyPicked) && (
                    <div className="mt-1 flex items-center gap-1.5 text-[10px] font-mono uppercase">
                      {iPicked && (
                        <span className="rounded-full bg-rose-500/30 px-2 py-0.5 text-rose-200 font-bold">
                          YOU
                        </span>
                      )}
                      {theyPicked && (
                        <span className="rounded-full bg-cyan-500/30 px-2 py-0.5 text-cyan-200 font-bold">
                          {isDuo ? partnerLabel : 'VIBE AI'}
                        </span>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Live Status / Reveal Banner */}
          <div className="mt-1 min-h-[44px] flex items-center justify-center">
            {!bothPicked ? (
              <div className="flex items-center gap-2 text-xs text-zinc-300">
                {myChoice ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 animate-pulse" />
                    <span>
                      Locked in! Waiting for {isDuo ? partnerLabel : 'AI'} to pick secretly...
                    </span>
                  </>
                ) : partnerChoice ? (
                  <>
                    <Sparkles className="h-4 w-4 text-amber-300 animate-bounce" />
                    <span>{partnerLabel} already locked in! Make your pick!</span>
                  </>
                ) : (
                  <span className="text-[11px] text-zinc-400">
                    Both pick secretly — choices reveal together!
                  </span>
                )}
              </div>
            ) : (
              <div className="flex w-full items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/50 px-3.5 py-2">
                <div className="text-left">
                  <p
                    className={`text-xs font-bold ${
                      isMatch ? 'text-emerald-300' : 'text-amber-300'
                    }`}
                  >
                    {isMatch ? 'SAME WAVELENGTH! 💞' : 'OPPOSITES ATTRACT! 😂'}
                  </p>
                  <p className="text-[10px] text-zinc-400">
                    {isMatch
                      ? 'You both picked the exact same vibe!'
                      : 'Different picks — talk about why!'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleNextQuestion}
                  className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#FF7B54] to-[#E11D48] px-3.5 py-1.5 text-xs font-bold text-white shadow-lg active:scale-95"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Next Card
                </button>
              </div>
            )}
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Skip / Shuffle Footer */}
      <div className="flex items-center justify-between text-[11px] text-zinc-400 px-1">
        <span>
          {isDuo
            ? peerCount >= 2
              ? `Live with ${partnerLabel}`
              : `Invite ${partnerLabel} for real couple telepathy!`
            : 'Switch to Duo above to play live together'}
        </span>
        <button
          type="button"
          onClick={handleNextQuestion}
          className="text-rose-300 hover:text-rose-200 font-semibold"
        >
          Skip →
        </button>
      </div>
    </div>
  );
};

export default TelepathyGame;
