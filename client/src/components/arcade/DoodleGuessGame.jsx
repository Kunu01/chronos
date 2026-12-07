import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Brush, Trash2, Send, Sparkles, Eye, Play } from 'lucide-react';
import { arcadeSfx } from './arcadeAudio';
import { tactileSfx, triggerHaptic } from '../../utils/tactileSfx';

const BRUSH_COLORS = ['#00F0FF', '#FF003C', '#FDE047', '#4ADE80', '#FB923C', '#FFFFFF'];

const WORD_POOL = [
  'HEART', 'STAR', 'UMBRELLA', 'CROWN', 'PIZZA', 'MOON', 'HOUSE', 'FLOWER',
  'ICE CREAM', 'SUNRISE', 'BOAT', 'CHAI CUP', 'BUTTERFLY', 'GUITAR', 'RAINBOW',
  'MOUNTAIN', 'GLASSES', 'BALLOON', 'DIAMOND', 'CAMPFIRE', 'CAMERA', 'ROCKET',
  'CUPCAKE', 'SNOWMAN', 'TREE', 'FISH', 'CANDLE', 'AIRPLANE', 'KEY', 'CLOCK',
];

// Procedural vector stroke presets [0..1] so Solo Mode has a live animated AI Sketch Artist!
const AI_SKETCHES = {
  HEART: {
    color: '#FF003C',
    strokes: [
      [[0.5, 0.78], [0.22, 0.5], [0.2, 0.32], [0.34, 0.22], [0.5, 0.36], [0.66, 0.22], [0.8, 0.32], [0.78, 0.5], [0.5, 0.78]],
    ],
  },
  STAR: {
    color: '#FDE047',
    strokes: [
      [[0.5, 0.16], [0.61, 0.42], [0.86, 0.44], [0.66, 0.61], [0.73, 0.85], [0.5, 0.7], [0.27, 0.85], [0.34, 0.61], [0.14, 0.44], [0.39, 0.42], [0.5, 0.16]],
    ],
  },
  HOUSE: {
    color: '#00F0FF',
    strokes: [
      [[0.24, 0.48], [0.5, 0.2], [0.76, 0.48]],
      [[0.3, 0.46], [0.3, 0.8], [0.7, 0.8], [0.7, 0.46], [0.3, 0.46]],
      [[0.45, 0.8], [0.45, 0.6], [0.55, 0.6], [0.55, 0.8]],
    ],
  },
  UMBRELLA: {
    color: '#FB923C',
    strokes: [
      [[0.2, 0.5], [0.3, 0.28], [0.5, 0.22], [0.7, 0.28], [0.8, 0.5], [0.2, 0.5]],
      [[0.5, 0.22], [0.5, 0.78], [0.43, 0.83], [0.38, 0.77]],
    ],
  },
  CROWN: {
    color: '#FDE047',
    strokes: [
      [[0.22, 0.72], [0.2, 0.35], [0.38, 0.55], [0.5, 0.28], [0.62, 0.55], [0.8, 0.35], [0.78, 0.72], [0.22, 0.72]],
    ],
  },
  PIZZA: {
    color: '#FB923C',
    strokes: [
      [[0.5, 0.82], [0.25, 0.26], [0.5, 0.2], [0.75, 0.26], [0.5, 0.82]],
      [[0.44, 0.42], [0.47, 0.42], [0.46, 0.45], [0.44, 0.42]],
      [[0.56, 0.52], [0.59, 0.52], [0.58, 0.55], [0.56, 0.52]],
    ],
  },
  BOAT: {
    color: '#00F0FF',
    strokes: [
      [[0.22, 0.65], [0.78, 0.65], [0.66, 0.8], [0.34, 0.8], [0.22, 0.65]],
      [[0.5, 0.65], [0.5, 0.22], [0.72, 0.55], [0.5, 0.55]],
    ],
  },
  DIAMOND: {
    color: '#00F0FF',
    strokes: [
      [[0.34, 0.25], [0.66, 0.25], [0.82, 0.42], [0.5, 0.82], [0.18, 0.42], [0.34, 0.25]],
      [[0.18, 0.42], [0.82, 0.42]],
    ],
  },
};

const pickChoices = (answer, count = 4) => {
  const others = WORD_POOL.filter((w) => w !== answer).sort(() => Math.random() - 0.5);
  return [answer, ...others.slice(0, count - 1)].sort(() => Math.random() - 0.5);
};

const maskWord = (word, revealFirst = false) =>
  word
    .split('')
    .map((ch, idx) => {
      if (ch === ' ') return '  ';
      if (revealFirst && idx === 0) return ch;
      return '_';
    })
    .join(' ');

const DoodleGuessGame = ({ playMode, role, socket, resetNonce, onHudUpdate }) => {
  const isDuo = playMode === 'duo';
  const myNum = isDuo ? (role === 'PARTNER_HER' ? 1 : 2) : 1;
  const partnerLabel = role === 'PARTNER_HER' ? 'HIM' : 'HER';

  const [drawerNum, setDrawerNum] = useState(isDuo ? 1 : 2); // In Solo, AI (2) sketches for you!
  const [phase, setPhase] = useState('picking'); // 'picking' | 'drawing' | 'revealed'
  const [wordOptions, setWordOptions] = useState(() =>
    [...WORD_POOL].sort(() => Math.random() - 0.5).slice(0, 3)
  );
  const [secretWord, setSecretWord] = useState('');
  const [quickChoices, setQuickChoices] = useState([]);
  const [guessInput, setGuessInput] = useState('');
  const [brushColor, setBrushColor] = useState(BRUSH_COLORS[0]);
  const [timeLeft, setTimeLeft] = useState(45);
  const [scores, setScores] = useState({ p1: 0, p2: 0 });
  const [statusBanner, setStatusBanner] = useState('');

  const canvasRef = useRef(null);
  const strokesRef = useRef([]);
  const activeStrokeRef = useRef(null);
  const aiDrawIntervalRef = useRef(null);

  const iAmDrawer = isDuo ? drawerNum === myNum : false;

  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    for (const stroke of strokesRef.current) {
      if (!stroke.points || stroke.points.length < 2) continue;
      ctx.strokeStyle = stroke.color || '#00F0FF';
      ctx.lineWidth = Math.max(3, w * 0.012);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = stroke.color || '#00F0FF';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      stroke.points.forEach(([nx, ny], idx) => {
        if (idx === 0) ctx.moveTo(nx * w, ny * h);
        else ctx.lineTo(nx * w, ny * h);
      });
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
  }, []);

  const clearBoard = useCallback(
    (broadcast = false) => {
      strokesRef.current = [];
      redrawCanvas();
      if (broadcast && isDuo && socket) {
        socket.emit('arcade:event', { gameId: 'doodle-guess', type: 'clear' });
      }
    },
    [redrawCanvas, isDuo, socket]
  );

  // Start Solo AI Sketch round
  const startSoloAiRound = useCallback(() => {
    clearInterval(aiDrawIntervalRef.current);
    const aiWords = Object.keys(AI_SKETCHES);
    const chosen = aiWords[Math.floor(Math.random() * aiWords.length)];
    const sketch = AI_SKETCHES[chosen];

    strokesRef.current = [];
    redrawCanvas();
    setSecretWord(chosen);
    setQuickChoices(pickChoices(chosen, 4));
    setPhase('drawing');
    setTimeLeft(35);
    setStatusBanner('AI ARTIST IS SKETCHING — GUESS FAST!');

    // Flatten segments to animate progressively
    const steps = [];
    sketch.strokes.forEach((poly, sIdx) => {
      for (let i = 1; i < poly.length; i++) {
        const a = poly[i - 1];
        const b = poly[i];
        for (let sub = 1; sub <= 5; sub++) {
          const t = sub / 5;
          steps.push({
            sIdx,
            pt: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
            start: a,
          });
        }
      }
    });

    let cursor = 0;
    aiDrawIntervalRef.current = setInterval(() => {
      if (cursor >= steps.length) {
        clearInterval(aiDrawIntervalRef.current);
        return;
      }
      const item = steps[cursor];
      if (!strokesRef.current[item.sIdx]) {
        strokesRef.current[item.sIdx] = {
          color: sketch.color,
          points: [item.start],
        };
      }
      strokesRef.current[item.sIdx].points.push(item.pt);
      redrawCanvas();
      cursor += 1;
    }, 95);
  }, [redrawCanvas]);

  useEffect(() => {
    clearInterval(aiDrawIntervalRef.current);
    setScores({ p1: 0, p2: 0 });
    setGuessInput('');
    if (!isDuo) {
      setDrawerNum(2);
      startSoloAiRound();
    } else {
      setDrawerNum(1);
      setPhase('picking');
      setSecretWord('');
      setWordOptions([...WORD_POOL].sort(() => Math.random() - 0.5).slice(0, 3));
      strokesRef.current = [];
      redrawCanvas();
    }
    return () => clearInterval(aiDrawIntervalRef.current);
  }, [playMode, resetNonce, isDuo, startSoloAiRound, redrawCanvas]);

  useEffect(() => {
    if (isDuo) {
      const myScore = myNum === 1 ? scores.p1 : scores.p2;
      const oppScore = myNum === 1 ? scores.p2 : scores.p1;
      onHudUpdate?.(
        `YOU: ${myScore}  //  ${partnerLabel}: ${oppScore}  •  ${
          iAmDrawer ? 'YOUR TURN TO DRAW 🎨' : `GUESS ${partnerLabel}'S DOODLE`
        }`
      );
    } else {
      onHudUpdate?.(`SOLVED: ${scores.p1}  •  TIME: ${timeLeft}s`);
    }
  }, [scores, isDuo, myNum, partnerLabel, iAmDrawer, timeLeft, onHudUpdate]);

  // Countdown timer during active drawing
  useEffect(() => {
    if (phase !== 'drawing') return undefined;
    const id = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          clearInterval(aiDrawIntervalRef.current);
          setPhase('revealed');
          setStatusBanner(`TIME UP! WORD WAS "${secretWord}"`);
          arcadeSfx.crash();
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [phase, secretWord]);

  // Resize canvas cleanly
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = 520;
    canvas.height = 340;
    redrawCanvas();
  }, [phase, redrawCanvas]);

  // Partner Duo Socket Synchronization
  useEffect(() => {
    if (!socket || !isDuo) return undefined;
    const onEvent = (payload) => {
      if (payload?.gameId !== 'doodle-guess') return;
      if (payload.type === 'start_draw') {
        strokesRef.current = [];
        redrawCanvas();
        setSecretWord(payload.word || 'HEART');
        setQuickChoices(Array.isArray(payload.choices) ? payload.choices : []);
        setTimeLeft(45);
        setPhase('drawing');
        setStatusBanner(`${partnerLabel} IS DRAWING!`);
      } else if (payload.type === 'stroke') {
        if (payload.stroke) {
          strokesRef.current.push(payload.stroke);
          redrawCanvas();
        }
      } else if (payload.type === 'clear') {
        strokesRef.current = [];
        redrawCanvas();
      } else if (payload.type === 'guessed') {
        arcadeSfx.win();
        triggerHaptic([30, 50, 60]);
        setScores((s) => ({ p1: s.p1 + 1, p2: s.p2 + 1 }));
        setPhase('revealed');
        setStatusBanner(`🎉 ${partnerLabel} GUESSED "${payload.word}"!`);
      } else if (payload.type === 'next_turn') {
        strokesRef.current = [];
        redrawCanvas();
        setDrawerNum(payload.nextDrawer === 2 ? 2 : 1);
        setWordOptions([...WORD_POOL].sort(() => Math.random() - 0.5).slice(0, 3));
        setSecretWord('');
        setPhase('picking');
      }
    };
    socket.on('arcade:event', onEvent);
    return () => socket.off('arcade:event', onEvent);
  }, [socket, isDuo, partnerLabel, redrawCanvas]);

  const handleSelectWordToDraw = (word) => {
    tactileSfx.dockTick();
    const choices = pickChoices(word, 4);
    strokesRef.current = [];
    redrawCanvas();
    setSecretWord(word);
    setQuickChoices(choices);
    setTimeLeft(45);
    setPhase('drawing');
    setStatusBanner(`DRAW: "${word}"`);
    if (isDuo && socket) {
      socket.emit('arcade:event', {
        gameId: 'doodle-guess',
        type: 'start_draw',
        word,
        choices,
      });
    }
  };

  const getNormPoint = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return [0.5, 0.5];
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return [
      Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
    ];
  };

  const onPointerDown = (e) => {
    if (!iAmDrawer || phase !== 'drawing') return;
    const pt = getNormPoint(e);
    const stroke = { color: brushColor, points: [pt] };
    activeStrokeRef.current = stroke;
    strokesRef.current.push(stroke);
  };

  const onPointerMove = (e) => {
    if (!iAmDrawer || phase !== 'drawing' || !activeStrokeRef.current) return;
    const pt = getNormPoint(e);
    activeStrokeRef.current.points.push(pt);
    redrawCanvas();
  };

  const onPointerUp = () => {
    if (!iAmDrawer || !activeStrokeRef.current) return;
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    if (isDuo && socket && finished.points.length > 1) {
      socket.emit('arcade:event', {
        gameId: 'doodle-guess',
        type: 'stroke',
        stroke: finished,
      });
    }
  };

  const submitGuess = (rawGuess) => {
    if (phase !== 'drawing' || iAmDrawer) return;
    const cleaned = String(rawGuess || '').trim().toUpperCase();
    if (!cleaned) return;
    setGuessInput('');

    if (cleaned === secretWord.toUpperCase()) {
      clearInterval(aiDrawIntervalRef.current);
      arcadeSfx.win();
      triggerHaptic([35, 50, 70]);
      setScores((s) => ({ p1: s.p1 + 1, p2: s.p2 + 1 }));
      setPhase('revealed');
      setStatusBanner(`🎉 NAILED IT! "${secretWord}"!`);
      if (isDuo && socket) {
        socket.emit('arcade:event', {
          gameId: 'doodle-guess',
          type: 'guessed',
          word: secretWord,
        });
      }
    } else {
      arcadeSfx.wall();
      triggerHaptic(25);
      setStatusBanner(`Not "${cleaned}" — keep guessing!`);
    }
  };

  const handleNextRound = () => {
    tactileSfx.dockTick();
    if (!isDuo) {
      startSoloAiRound();
      return;
    }
    const nextDrawer = drawerNum === 1 ? 2 : 1;
    strokesRef.current = [];
    redrawCanvas();
    setDrawerNum(nextDrawer);
    setWordOptions([...WORD_POOL].sort(() => Math.random() - 0.5).slice(0, 3));
    setSecretWord('');
    setPhase('picking');
    if (socket) {
      socket.emit('arcade:event', {
        gameId: 'doodle-guess',
        type: 'next_turn',
        nextDrawer,
      });
    }
  };

  return (
    <div className="flex h-full w-full max-w-lg flex-col justify-between gap-1.5 p-1.5 sm:p-3 select-none overflow-hidden">
      {/* Top Status & Hint Bar */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-zinc-900/90 px-3 py-1.5 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-white truncate">
          <Brush className="h-3.5 w-3.5 text-[#00F0FF] shrink-0" />
          {phase === 'picking'
            ? iAmDrawer
              ? 'Pick a secret word to draw!'
              : `${partnerLabel} is picking a word...`
            : iAmDrawer
            ? `DRAW: ${secretWord}`
            : phase === 'revealed'
            ? statusBanner
            : `HINT: ${maskWord(secretWord, timeLeft <= 20)}`}
        </span>
        {phase === 'drawing' && (
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
              timeLeft <= 10 ? 'bg-rose-500/25 text-rose-300 animate-pulse' : 'bg-white/10 text-[#00F0FF]'
            }`}
          >
            {timeLeft}s
          </span>
        )}
      </div>

      {/* Main Neon Sketchpad Arena */}
      <div className="relative flex-1 min-h-0 overflow-hidden rounded-2xl border border-white/15 bg-[#090B12] flex items-center justify-center">
        <canvas
          ref={canvasRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerUp}
          className={`h-full w-full object-contain touch-none ${
            iAmDrawer && phase === 'drawing' ? 'cursor-crosshair' : 'cursor-default'
          }`}
        />

        {/* Word Picker Overlay for Artist */}
        {phase === 'picking' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 p-4 text-center backdrop-blur-sm">
            {iAmDrawer ? (
              <>
                <Sparkles className="h-6 w-6 text-amber-300 mb-2" />
                <h3 className="font-serif text-lg font-bold text-white mb-3">
                  Choose Your Secret Doodle
                </h3>
                <div className="flex flex-wrap justify-center gap-2">
                  {wordOptions.map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => handleSelectWordToDraw(w)}
                      className="rounded-full border border-[#00F0FF]/50 bg-[#00F0FF]/15 px-4 py-2 font-mono text-xs font-bold text-white hover:bg-[#00F0FF] hover:text-black transition-all active:scale-95"
                    >
                      {w}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center gap-2">
                <Eye className="h-6 w-6 text-rose-400 animate-pulse" />
                <p className="text-xs font-semibold text-zinc-200">
                  {partnerLabel} is choosing a secret word to draw for you...
                </p>
              </div>
            )}
          </div>
        )}

        {/* Round Revealed Overlay */}
        {phase === 'revealed' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/75 p-4 text-center backdrop-blur-xs">
            <p className="font-serif text-xl font-bold text-white">{statusBanner}</p>
            <button
              type="button"
              onClick={handleNextRound}
              className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#FF7B54] to-[#E11D48] px-5 py-2 text-xs font-bold text-white shadow-lg active:scale-95"
            >
              <Play className="h-3.5 w-3.5" />
              {isDuo ? 'Swap Roles & Draw Next' : 'Next Sketch'}
            </button>
          </div>
        )}
      </div>

      {/* Bottom Controls: Brush Palette for Drawer OR Fast-Guess Chips + Input for Guesser */}
      {phase === 'drawing' && iAmDrawer && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-zinc-900/90 px-3 py-1.5">
          <div className="flex items-center gap-1.5">
            {BRUSH_COLORS.map((col) => (
              <button
                key={col}
                type="button"
                onClick={() => setBrushColor(col)}
                style={{ backgroundColor: col }}
                className={`h-6 w-6 rounded-full border-2 transition-transform ${
                  brushColor === col ? 'scale-115 border-white shadow-md' : 'border-transparent opacity-75'
                }`}
                aria-label={`Brush color ${col}`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => clearBoard(true)}
            className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-rose-500/25 hover:text-rose-200"
          >
            <Trash2 className="h-3 w-3" />
            Clear
          </button>
        </div>
      )}

      {phase === 'drawing' && !iAmDrawer && (
        <div className="space-y-1.5">
          {quickChoices.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {quickChoices.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  onClick={() => submitGuess(choice)}
                  className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[11px] font-semibold text-white hover:border-[#00F0FF] hover:bg-[#00F0FF]/15 active:scale-95 transition"
                >
                  {choice}
                </button>
              ))}
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitGuess(guessInput);
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              value={guessInput}
              onChange={(e) => setGuessInput(e.target.value)}
              placeholder="Or type your guess..."
              className="flex-1 rounded-full border border-white/15 bg-zinc-900 px-3.5 py-1.5 text-xs text-white placeholder-zinc-400 focus:border-[#00F0FF] focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-full bg-[#00F0FF] px-3.5 py-1.5 text-xs font-bold text-black"
            >
              <Send className="h-3 w-3" />
              Guess
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

export default DoodleGuessGame;
