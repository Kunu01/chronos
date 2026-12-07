import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Flame, Send, Lightbulb, Play, Sparkles } from 'lucide-react';
import { arcadeSfx } from './arcadeAudio';
import { tactileSfx, triggerHaptic } from '../../utils/tactileSfx';

const TURN_SECONDS = 14;

const AI_WORDS_BY_LETTER = {
  A: ['ADORE', 'ALWAYS', 'AMBER', 'ANGEL', 'AUTUMN', 'ASTRAL', 'APPLE'],
  B: ['BLISS', 'BREEZE', 'BLOOM', 'BRIGHT', 'BUTTERFLY', 'BELOVED'],
  C: ['CHERISH', 'COZY', 'CHAI', 'CANDLE', 'COMET', 'CHARM', 'CLOUD'],
  D: ['DREAM', 'DAWN', 'DANCE', 'DARLING', 'DELIGHT', 'DIAMOND'],
  E: ['ETERNAL', 'EMBER', 'EMBRACE', 'ECHO', 'ENCHANT', 'ECLIPSE'],
  F: ['FOREVER', 'FIREFLY', 'FLAME', 'FLOWER', 'FOND', 'FABLE'],
  G: ['GLOW', 'GOLDEN', 'GRACE', 'GENTLE', 'GALAXY', 'GARDEN'],
  H: ['HEART', 'HONEY', 'HAVEN', 'HARMONY', 'HORIZON', 'HUG'],
  I: ['INFINITY', 'ISLAND', 'IVORY', 'IRIS', 'IGNITE'],
  J: ['JOURNEY', 'JOYFUL', 'JASMINE', 'JEWEL'],
  K: ['KINDRED', 'KISS', 'KARMA', 'KEEPSAKE'],
  L: ['LOVE', 'LAUGHTER', 'LANTERN', 'LULLABY', 'LIGHT', 'LOTUS'],
  M: ['MEMORY', 'MOONLIGHT', 'MAGIC', 'MELODY', 'MIRACLE', 'MANGO'],
  N: ['NIGHT', 'NECTAR', 'NORTH', 'NOBLE', 'NOVA'],
  O: ['OCEAN', 'OASIS', 'ORBIT', 'ORCHID', 'OLIVE'],
  P: ['PROMISE', 'PASSION', 'PEARL', 'POLAROID', 'PETAL', 'PEACE'],
  Q: ['QUIET', 'QUEEN', 'QUEST', 'QUILT'],
  R: ['ROMANCE', 'RAINBOW', 'RADIANT', 'RIVER', 'ROSE', 'RHYTHM'],
  S: ['SUNSET', 'STARLIGHT', 'SERENE', 'SPARK', 'SWEET', 'SMILE'],
  T: ['TOGETHER', 'TREASURE', 'TWILIGHT', 'TENDER', 'TRAIN', 'TRUST'],
  U: ['UNIVERSE', 'UNITY', 'UPLIFT', 'UNIQUE'],
  V: ['VELVET', 'VOYAGE', 'VALLEY', 'VIVID', 'VIBRANT'],
  W: ['WARMTH', 'WHISPER', 'WONDER', 'WISH', 'WALTZ'],
  X: ['XENON', 'XYLOPHONE'],
  Y: ['YEARN', 'YOUTH', 'YELLOW', 'YONDER'],
  Z: ['ZENITH', 'ZEPHYR', 'ZEST', 'ZODIAC'],
};

const START_WORDS = ['LOVE', 'STARLIGHT', 'JOURNEY', 'SUNSET', 'MEMORY', 'DREAM', 'SPARK'];

const WordChainGame = ({ playMode, role, socket, resetNonce, onHudUpdate }) => {
  const isDuo = playMode === 'duo';
  const myNum = isDuo ? (role === 'PARTNER_HER' ? 1 : 2) : 1;
  const partnerNum = myNum === 1 ? 2 : 1;
  const partnerLabel = role === 'PARTNER_HER' ? 'HIM' : 'HER';

  const [chain, setChain] = useState(['LOVE']);
  const [turnNum, setTurnNum] = useState(1);
  const [timeLeft, setTimeLeft] = useState(TURN_SECONDS);
  const [wordInput, setWordInput] = useState('');
  const [errorHint, setErrorHint] = useState('');
  const [lifelineUsed, setLifelineUsed] = useState(false);
  const [winnerNum, setWinnerNum] = useState(null);
  const [scores, setScores] = useState({ p1: 0, p2: 0 });

  const chainRef = useRef(chain);
  const aiTimerRef = useRef(null);
  chainRef.current = chain;

  const lastWord = chain[chain.length - 1] || 'LOVE';
  const requiredLetter = lastWord[lastWord.length - 1].toUpperCase();
  const isMyTurn = !winnerNum && turnNum === myNum;

  const startFreshRound = useCallback((starter = 1, seedWord = 'LOVE', resetScores = false) => {
    clearTimeout(aiTimerRef.current);
    const initial = [seedWord.toUpperCase()];
    chainRef.current = initial;
    setChain(initial);
    setTurnNum(starter);
    setTimeLeft(TURN_SECONDS);
    setWordInput('');
    setErrorHint('');
    setLifelineUsed(false);
    setWinnerNum(null);
    if (resetScores) setScores({ p1: 0, p2: 0 });
  }, []);

  useEffect(() => {
    const seed = START_WORDS[Math.floor(Math.random() * START_WORDS.length)];
    startFreshRound(1, seed, true);
    return () => clearTimeout(aiTimerRef.current);
  }, [playMode, resetNonce, startFreshRound]);

  useEffect(() => {
    const myWins = myNum === 1 ? scores.p1 : scores.p2;
    const oppWins = myNum === 1 ? scores.p2 : scores.p1;
    onHudUpdate?.(
      `YOU: ${myWins}  //  ${isDuo ? partnerLabel : 'AI'}: ${oppWins}  •  CHAIN: ${chain.length} WORDS`
    );
  }, [scores, myNum, isDuo, partnerLabel, chain.length, onHudUpdate]);

  const applyPlayedWord = useCallback((word, playerNum) => {
    const upper = word.toUpperCase();
    const nextChain = [...chainRef.current, upper];
    chainRef.current = nextChain;
    setChain(nextChain);
    setTurnNum(playerNum === 1 ? 2 : 1);
    setTimeLeft(TURN_SECONDS);
    setErrorHint('');
    arcadeSfx.boost();
    triggerHaptic(18);
  }, []);

  // Fuse countdown
  useEffect(() => {
    if (winnerNum) return undefined;
    const id = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          const victor = turnNum === 1 ? 2 : 1;
          setWinnerNum(victor);
          setScores((s) => ({
            p1: s.p1 + (victor === 1 ? 1 : 0),
            p2: s.p2 + (victor === 2 ? 1 : 0),
          }));
          if (victor === myNum) arcadeSfx.win();
          else arcadeSfx.crash();
          return 0;
        }
        if (prev <= 4) arcadeSfx.wall();
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [winnerNum, turnNum, myNum]);

  // Solo AI word response
  useEffect(() => {
    if (isDuo || winnerNum || turnNum !== 2) return undefined;
    aiTimerRef.current = setTimeout(() => {
      const used = new Set(chainRef.current);
      const candidates = (AI_WORDS_BY_LETTER[requiredLetter] || []).filter((w) => !used.has(w));
      if (candidates.length > 0) {
        const pick = candidates[Math.floor(Math.random() * candidates.length)];
        applyPlayedWord(pick, 2);
      }
    }, 950 + Math.random() * 900);
    return () => clearTimeout(aiTimerRef.current);
  }, [isDuo, winnerNum, turnNum, requiredLetter, applyPlayedWord]);

  // Duo socket sync
  useEffect(() => {
    if (!socket || !isDuo) return undefined;
    const onEvent = (payload) => {
      if (payload?.gameId !== 'word-chain') return;
      if (payload.type === 'word' && payload.word) {
        applyPlayedWord(String(payload.word), partnerNum);
      } else if (payload.type === 'restart') {
        startFreshRound(payload.starter === 2 ? 2 : 1, payload.seedWord || 'LOVE', false);
      }
    };
    socket.on('arcade:event', onEvent);
    return () => socket.off('arcade:event', onEvent);
  }, [socket, isDuo, partnerNum, applyPlayedWord, startFreshRound]);

  const handleSubmitWord = (e) => {
    e?.preventDefault?.();
    if (!isMyTurn) return;
    const raw = wordInput.trim().toUpperCase().replace(/[^A-Z]/g, '');
    if (raw.length < 3) {
      setErrorHint('At least 3 letters!');
      arcadeSfx.wall();
      return;
    }
    if (raw[0] !== requiredLetter) {
      setErrorHint(`Must start with "${requiredLetter}"!`);
      arcadeSfx.wall();
      return;
    }
    if (chainRef.current.includes(raw)) {
      setErrorHint(`"${raw}" was already used!`);
      arcadeSfx.wall();
      return;
    }

    setWordInput('');
    applyPlayedWord(raw, myNum);
    if (isDuo && socket) {
      socket.emit('arcade:event', {
        gameId: 'word-chain',
        type: 'word',
        word: raw,
      });
    }
  };

  const handleUseLifeline = () => {
    if (!isMyTurn || lifelineUsed) return;
    const used = new Set(chainRef.current);
    const candidates = (AI_WORDS_BY_LETTER[requiredLetter] || []).filter((w) => !used.has(w));
    if (candidates.length > 0) {
      tactileSfx.dockTick();
      setLifelineUsed(true);
      setWordInput(candidates[0]);
    }
  };

  const handleRematch = () => {
    const nextStarter = turnNum === 1 ? 2 : 1;
    const seed = START_WORDS[Math.floor(Math.random() * START_WORDS.length)];
    startFreshRound(nextStarter, seed, false);
    if (isDuo && socket) {
      socket.emit('arcade:event', {
        gameId: 'word-chain',
        type: 'restart',
        starter: nextStarter,
        seedWord: seed,
      });
    }
  };

  return (
    <div className="flex h-full w-full max-w-lg flex-col justify-between p-2 sm:p-4 select-none overflow-hidden">
      {/* Ticking Spark Bomb Fuse */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-amber-300">
            <Flame className={`h-4 w-4 ${timeLeft <= 4 ? 'text-rose-500 animate-ping' : 'text-amber-400'}`} />
            {winnerNum
              ? winnerNum === myNum
                ? 'SPARK VICTORY!'
                : `${isDuo ? partnerLabel : 'AI'} WON THE CHAIN!`
              : isMyTurn
              ? 'YOUR FUSE — PASS THE WORD!'
              : `${isDuo ? partnerLabel : 'AI'} IS THINKING...`}
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-bold ${
              timeLeft <= 4 ? 'bg-rose-600 text-white' : 'bg-white/10 text-white'
            }`}
          >
            {timeLeft}s
          </span>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
          <div
            style={{ width: `${(timeLeft / TURN_SECONDS) * 100}%` }}
            className={`h-full rounded-full transition-all duration-300 ${
              timeLeft <= 4
                ? 'bg-gradient-to-r from-red-600 to-rose-400'
                : 'bg-gradient-to-r from-[#00F0FF] via-amber-400 to-rose-500'
            }`}
          />
        </div>
      </div>

      {/* Center Word Spotlight */}
      <div className="my-auto flex flex-col items-center gap-3 py-2 text-center">
        <div className="flex flex-wrap items-center justify-center gap-1.5 max-h-16 overflow-hidden px-2">
          {chain.slice(-5).map((w, idx, arr) => {
            const isLatest = idx === arr.length - 1;
            return (
              <span
                key={`${w}-${idx}`}
                className={`rounded-full px-3 py-1 font-mono text-xs font-bold ${
                  isLatest
                    ? 'border border-[#00F0FF] bg-[#00F0FF]/15 text-white shadow-[0_0_15px_rgba(0,240,255,0.25)]'
                    : 'bg-white/5 text-zinc-400'
                }`}
              >
                {w.slice(0, -1)}
                <span className="text-[#00F0FF] underline">{w.slice(-1)}</span>
              </span>
            );
          })}
        </div>

        <div className="flex flex-col items-center rounded-3xl border border-white/12 bg-gradient-to-b from-white/[0.06] to-white/[0.02] px-7 py-4 shadow-xl">
          <span className="font-mono text-[10px] uppercase tracking-[0.25em] text-zinc-400">
            NEXT WORD MUST START WITH
          </span>
          <span className="mt-1 font-mono text-5xl sm:text-6xl font-black text-[#00F0FF] drop-shadow-[0_0_20px_rgba(0,240,255,0.55)]">
            {requiredLetter}
          </span>
        </div>

        {errorHint && (
          <p className="rounded-full bg-rose-500/20 border border-rose-400/40 px-3 py-1 text-xs font-semibold text-rose-200">
            {errorHint}
          </p>
        )}
      </div>

      {/* Bottom Input or Play Again */}
      {winnerNum ? (
        <div className="flex flex-col items-center gap-2 pb-1">
          <p className="text-xs text-zinc-300">
            Chain reached <strong className="text-white">{chain.length}</strong> words!
          </p>
          <button
            type="button"
            onClick={handleRematch}
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#FF7B54] to-[#E11D48] px-6 py-2.5 text-xs font-bold text-white shadow-lg active:scale-95"
          >
            <Play className="h-3.5 w-3.5" />
            Play Next Chain
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmitWord} className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!isMyTurn || lifelineUsed}
            onClick={handleUseLifeline}
            title="1 Free Word Hint per Round"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition ${
              !lifelineUsed && isMyTurn
                ? 'border-amber-400/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                : 'border-white/10 bg-white/5 text-zinc-600 opacity-50'
            }`}
          >
            <Lightbulb className="h-4 w-4" />
          </button>

          <input
            type="text"
            value={wordInput}
            disabled={!isMyTurn}
            onChange={(e) => {
              setWordInput(e.target.value);
              if (errorHint) setErrorHint('');
            }}
            placeholder={
              isMyTurn
                ? `Type a word starting with "${requiredLetter}"...`
                : `Waiting for ${isDuo ? partnerLabel : 'AI'}...`
            }
            className="flex-1 rounded-full border border-white/15 bg-zinc-900 px-4 py-2.5 font-mono text-xs uppercase text-white placeholder-zinc-500 focus:border-[#00F0FF] focus:outline-none disabled:opacity-50"
          />

          <button
            type="submit"
            disabled={!isMyTurn}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-gradient-to-r from-[#FF7B54] to-[#E11D48] px-4 text-xs font-bold text-white shadow-lg active:scale-95 disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5" />
            Pass
          </button>
        </form>
      )}
    </div>
  );
};

export default WordChainGame;
