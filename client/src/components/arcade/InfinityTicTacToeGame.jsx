import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion } from 'framer-motion';
import { Infinity as InfinityIcon, Play, Sparkles } from 'lucide-react';
import { arcadeSfx } from './arcadeAudio';
import { tactileSfx, triggerHaptic } from '../../utils/tactileSfx';

const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

const checkWinLine = (moves) => {
  const set = new Set(moves);
  for (const line of WIN_LINES) {
    if (line.every((idx) => set.has(idx))) return line;
  }
  return null;
};

const simulateMove = (currentMoves, cell) => {
  const next = currentMoves.length >= 3 ? [...currentMoves.slice(1), cell] : [...currentMoves, cell];
  return next;
};

const chooseSmartAiMove = (p1Moves, p2Moves) => {
  const occupied = new Set([...p1Moves, ...p2Moves]);
  const free = [];
  for (let i = 0; i < 9; i++) {
    if (!occupied.has(i)) free.push(i);
  }
  if (!free.length) return -1;

  // 1. Immediate AI (p2) post-vanish win
  for (const cell of free) {
    const nextAi = simulateMove(p2Moves, cell);
    if (checkWinLine(nextAi)) return cell;
  }

  // 2. Block Player (p1) post-vanish win on their next turn
  for (const cell of free) {
    const nextPlayer = simulateMove(p1Moves, cell);
    if (checkWinLine(nextPlayer)) return cell;
  }

  // 3. Center & corner priority with slight randomness
  const weights = [3, 1, 3, 1, 5, 1, 3, 1, 3];
  let bestCell = free[0];
  let bestScore = -Infinity;
  for (const cell of free) {
    const nextAi = simulateMove(p2Moves, cell);
    let score = weights[cell] + Math.random() * 1.4;
    // Bonus for creating 2-in-a-row threats
    for (const line of WIN_LINES) {
      const count = line.filter((c) => nextAi.includes(c)).length;
      const blocked = line.some((c) => p1Moves.includes(c));
      if (count === 2 && !blocked) score += 3.5;
    }
    if (score > bestScore) {
      bestScore = score;
      bestCell = cell;
    }
  }
  return bestCell;
};

const InfinityTicTacToeGame = ({ playMode, role, socket, peerCount, resetNonce, onHudUpdate }) => {
  const isDuo = playMode === 'duo';
  const myNum = isDuo ? (role === 'PARTNER_HER' ? 1 : 2) : 1;
  const partnerNum = myNum === 1 ? 2 : 1;
  const partnerLabel = role === 'PARTNER_HER' ? 'HIM' : 'HER';

  const [p1Moves, setP1Moves] = useState([]);
  const [p2Moves, setP2Moves] = useState([]);
  const [turnNum, setTurnNum] = useState(1);
  const [starterNum, setStarterNum] = useState(1);
  const [winState, setWinState] = useState(null); // { winner: 1|2, line: [] }
  const [scores, setScores] = useState({ p1: 0, p2: 0 });

  const stateRef = useRef({ p1Moves: [], p2Moves: [] });
  const aiTimerRef = useRef(null);
  stateRef.current = { p1Moves, p2Moves };

  const resetRound = useCallback((nextStarter = 1, resetScoresToo = false) => {
    clearTimeout(aiTimerRef.current);
    stateRef.current = { p1Moves: [], p2Moves: [] };
    setP1Moves([]);
    setP2Moves([]);
    setTurnNum(nextStarter);
    setStarterNum(nextStarter);
    setWinState(null);
    if (resetScoresToo) setScores({ p1: 0, p2: 0 });
  }, []);

  useEffect(() => {
    resetRound(1, true);
    return () => clearTimeout(aiTimerRef.current);
  }, [playMode, resetNonce, resetRound]);

  useEffect(() => {
    const myScore = myNum === 1 ? scores.p1 : scores.p2;
    const oppScore = myNum === 1 ? scores.p2 : scores.p1;
    onHudUpdate?.(
      `YOU: ${myScore}  //  ${isDuo ? partnerLabel : 'AI'}: ${oppScore}  •  MAX 3 MARKS EACH`
    );
  }, [scores, myNum, isDuo, partnerLabel, onHudUpdate]);

  const applyMove = useCallback((cell, playerNum) => {
    const { p1Moves: cur1, p2Moves: cur2 } = stateRef.current;
    if (cur1.includes(cell) || cur2.includes(cell)) return;

    const next1 = playerNum === 1 ? simulateMove(cur1, cell) : cur1;
    const next2 = playerNum === 2 ? simulateMove(cur2, cell) : cur2;

    stateRef.current = { p1Moves: next1, p2Moves: next2 };
    setP1Moves(next1);
    setP2Moves(next2);

    const activeList = playerNum === 1 ? next1 : next2;
    const line = checkWinLine(activeList);

    if (line) {
      setWinState({ winner: playerNum, line });
      setScores((s) => ({
        p1: s.p1 + (playerNum === 1 ? 1 : 0),
        p2: s.p2 + (playerNum === 2 ? 1 : 0),
      }));
      arcadeSfx.win();
      triggerHaptic([35, 50, 70]);
    } else {
      setTurnNum(playerNum === 1 ? 2 : 1);
      arcadeSfx.hit();
      triggerHaptic(16);
    }
  }, []);

  // Solo AI turn
  useEffect(() => {
    if (isDuo || winState || turnNum !== 2) return undefined;
    aiTimerRef.current = setTimeout(() => {
      const move = chooseSmartAiMove(stateRef.current.p1Moves, stateRef.current.p2Moves);
      if (move !== -1) applyMove(move, 2);
    }, 420);
    return () => clearTimeout(aiTimerRef.current);
  }, [isDuo, winState, turnNum, p1Moves, p2Moves, applyMove]);

  // Partner Duo sync
  useEffect(() => {
    if (!socket || !isDuo) return undefined;
    const onEvent = (payload) => {
      if (payload?.gameId !== 'infinity-ttt') return;
      if (payload.type === 'move' && typeof payload.cell === 'number') {
        applyMove(payload.cell, partnerNum);
      } else if (payload.type === 'reset') {
        resetRound(payload.nextStarter === 2 ? 2 : 1, false);
      }
    };
    socket.on('arcade:event', onEvent);
    return () => socket.off('arcade:event', onEvent);
  }, [socket, isDuo, partnerNum, applyMove, resetRound]);

  const handleCellClick = (cell) => {
    if (winState || turnNum !== myNum) return;
    if (p1Moves.includes(cell) || p2Moves.includes(cell)) return;
    applyMove(cell, myNum);
    if (isDuo && socket) {
      socket.emit('arcade:event', {
        gameId: 'infinity-ttt',
        type: 'move',
        cell,
      });
    }
  };

  const handlePlayAgain = () => {
    tactileSfx.dockTick();
    const nextStarter = starterNum === 1 ? 2 : 1;
    resetRound(nextStarter, false);
    if (isDuo && socket) {
      socket.emit('arcade:event', {
        gameId: 'infinity-ttt',
        type: 'reset',
        nextStarter,
      });
    }
  };

  // Identify which cell is about to vanish on the active player's next placement!
  const vanishingP1 = !winState && turnNum === 1 && p1Moves.length === 3 ? p1Moves[0] : -1;
  const vanishingP2 = !winState && turnNum === 2 && p2Moves.length === 3 ? p2Moves[0] : -1;

  return (
    <div className="flex h-full w-full max-w-md flex-col items-center justify-between p-2 sm:p-4 select-none">
      {/* Rule & Turn Pill */}
      <div className="text-center space-y-1">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-zinc-200">
          <InfinityIcon className="h-3.5 w-3.5 text-[#00F0FF]" />
          <span>
            {winState
              ? winState.winner === myNum
                ? 'INFINITY VICTORY!'
                : `${isDuo ? partnerLabel : 'AI'} WINS ROUND!`
              : turnNum === myNum
              ? 'YOUR TURN — 4TH MOVE FADES OLDEST!'
              : isDuo && peerCount < 2
              ? `WAITING FOR ${partnerLabel}...`
              : `${isDuo ? partnerLabel : 'AI'}'S TURN...`}
          </span>
        </div>
      </div>

      {/* 3x3 Glowing Tactical Grid */}
      <div className="my-auto grid grid-cols-3 gap-2.5 sm:gap-3 w-full max-w-[270px] sm:max-w-[300px] aspect-square">
        {Array.from({ length: 9 }).map((_, idx) => {
          const isP1 = p1Moves.includes(idx);
          const isP2 = p2Moves.includes(idx);
          const isFading = idx === vanishingP1 || idx === vanishingP2;
          const isWinCell = winState?.line?.includes(idx);

          return (
            <motion.button
              key={idx}
              type="button"
              whileTap={{ scale: 0.93 }}
              onClick={() => handleCellClick(idx)}
              className={`relative flex items-center justify-center rounded-2xl border text-3xl sm:text-4xl font-black transition-all ${
                isWinCell
                  ? 'border-emerald-400 bg-emerald-500/25 shadow-[0_0_24px_rgba(52,211,153,0.5)]'
                  : isP1
                  ? 'border-rose-400/50 bg-rose-500/15 text-rose-400 shadow-[0_0_16px_rgba(244,63,94,0.25)]'
                  : isP2
                  ? 'border-[#00F0FF]/50 bg-[#00F0FF]/15 text-[#00F0FF] shadow-[0_0_16px_rgba(0,240,255,0.25)]'
                  : 'border-white/12 bg-white/[0.03] hover:border-white/30 hover:bg-white/[0.07]'
              } ${isFading ? 'opacity-45 border-dashed animate-pulse' : ''}`}
            >
              {isP1 ? '✕' : isP2 ? '◯' : ''}
              {isFading && (
                <span className="absolute bottom-1 font-mono text-[8px] font-bold uppercase tracking-widest text-amber-300">
                  FADES
                </span>
              )}
            </motion.button>
          );
        })}
      </div>

      {/* Footer / Rematch */}
      {winState ? (
        <button
          type="button"
          onClick={handlePlayAgain}
          className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#FF7B54] to-[#E11D48] px-6 py-2 text-xs font-bold text-white shadow-lg active:scale-95"
        >
          <Play className="h-3.5 w-3.5" />
          Next Blitz Round
        </button>
      ) : (
        <p className="text-[11px] text-zinc-400 text-center">
          Zero draws possible! Only 3 marks stay alive — dashed mark vanishes next.
        </p>
      )}
    </div>
  );
};

export default InfinityTicTacToeGame;
