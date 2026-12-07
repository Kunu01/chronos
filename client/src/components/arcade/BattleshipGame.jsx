import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Crosshair, Shuffle, ShieldCheck, Flame, Play } from 'lucide-react';
import { arcadeSfx } from './arcadeAudio';
import { tactileSfx, triggerHaptic } from '../../utils/tactileSfx';

const GRID = 6;
const TOTAL_CELLS = GRID * GRID;
const SHIP_LENGTHS = [3, 2, 2]; // 7 total fleet cells on a 6x6 radar grid

const generateRandomFleet = () => {
  const occupied = new Set();
  for (const len of SHIP_LENGTHS) {
    let placed = false;
    let attempts = 0;
    while (!placed && attempts < 120) {
      attempts += 1;
      const horiz = Math.random() > 0.5;
      const r = Math.floor(Math.random() * (horiz ? GRID : GRID - len + 1));
      const c = Math.floor(Math.random() * (horiz ? GRID - len + 1 : GRID));
      const cells = [];
      for (let k = 0; k < len; k++) {
        const idx = (r + (horiz ? 0 : k)) * GRID + (c + (horiz ? k : 0));
        cells.push(idx);
      }
      if (cells.every((idx) => !occupied.has(idx))) {
        cells.forEach((idx) => occupied.add(idx));
        placed = true;
      }
    }
  }
  return Array.from(occupied);
};

const chooseAiShot = (aiShotsMap) => {
  // Hunt & Target: check orthogonal neighbors of any known hit first!
  const hits = Object.entries(aiShotsMap)
    .filter(([, status]) => status === 'hit')
    .map(([k]) => Number(k));

  const candidates = [];
  for (const h of hits) {
    const r = Math.floor(h / GRID);
    const c = h % GRID;
    [
      [r - 1, c],
      [r + 1, c],
      [r, c - 1],
      [r, c + 1],
    ].forEach(([nr, nc]) => {
      if (nr >= 0 && nr < GRID && nc >= 0 && nc < GRID) {
        const idx = nr * GRID + nc;
        if (!aiShotsMap[idx]) candidates.push(idx);
      }
    });
  }
  if (candidates.length > 0) {
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  const untried = [];
  for (let i = 0; i < TOTAL_CELLS; i++) {
    if (!aiShotsMap[i]) untried.push(i);
  }
  if (!untried.length) return -1;
  return untried[Math.floor(Math.random() * untried.length)];
};

const BattleshipGame = ({ playMode, role, socket, resetNonce, onHudUpdate }) => {
  const isDuo = playMode === 'duo';
  const myNum = isDuo ? (role === 'PARTNER_HER' ? 1 : 2) : 1;
  const partnerNum = myNum === 1 ? 2 : 1;
  const partnerLabel = role === 'PARTNER_HER' ? 'HIM' : 'HER';

  const [myFleet, setMyFleet] = useState(generateRandomFleet);
  const [aiFleet, setAiFleet] = useState(generateRandomFleet);
  const [myReady, setMyReady] = useState(false);
  const [partnerReady, setPartnerReady] = useState(!isDuo);
  const [turnNum, setTurnNum] = useState(1);
  const [myShots, setMyShots] = useState({}); // { [cellIdx]: 'hit' | 'miss' }
  const [enemyShots, setEnemyShots] = useState({}); // { [cellIdx]: 'hit' | 'miss' }
  const [awaitingShotAck, setAwaitingShotAck] = useState(false);
  const [winnerNum, setWinnerNum] = useState(null);
  const [banner, setBanner] = useState('ARRANGE YOUR LOVE FLEET');
  const [scores, setScores] = useState({ me: 0, opp: 0 });

  const myFleetRef = useRef(myFleet);
  const enemyShotsRef = useRef(enemyShots);
  const aiTimerRef = useRef(null);
  myFleetRef.current = myFleet;
  enemyShotsRef.current = enemyShots;

  const battleLive = myReady && (partnerReady || !isDuo) && !winnerNum;
  const myHitsCount = Object.values(myShots).filter((v) => v === 'hit').length;
  const oppHitsCount = Object.values(enemyShots).filter((v) => v === 'hit').length;

  const resetBattle = useCallback(
    (resetScores = false) => {
      clearTimeout(aiTimerRef.current);
      const nextMy = generateRandomFleet();
      myFleetRef.current = nextMy;
      setMyFleet(nextMy);
      setAiFleet(generateRandomFleet());
      setMyReady(false);
      setPartnerReady(!isDuo);
      setTurnNum(1);
      setMyShots({});
      setEnemyShots({});
      enemyShotsRef.current = {};
      setAwaitingShotAck(false);
      setWinnerNum(null);
      setBanner('SHUFFLE OR LOCK YOUR FLEET');
      if (resetScores) setScores({ me: 0, opp: 0 });
    },
    [isDuo]
  );

  useEffect(() => {
    resetBattle(true);
    return () => clearTimeout(aiTimerRef.current);
  }, [playMode, resetNonce, resetBattle]);

  useEffect(() => {
    onHudUpdate?.(
      `HITS: ${myHitsCount}/7  //  ${isDuo ? partnerLabel : 'AI'}: ${oppHitsCount}/7  •  WINS: ${scores.me}-${scores.opp}`
    );
  }, [myHitsCount, oppHitsCount, isDuo, partnerLabel, scores, onHudUpdate]);

  // Solo AI torpedo turn (with bonus shot if AI hits!)
  useEffect(() => {
    if (isDuo || !battleLive || turnNum !== 2) return undefined;
    aiTimerRef.current = setTimeout(() => {
      const target = chooseAiShot(enemyShotsRef.current);
      if (target === -1) return;
      const isHit = myFleetRef.current.includes(target);
      const nextEnemyShots = {
        ...enemyShotsRef.current,
        [target]: isHit ? 'hit' : 'miss',
      };
      enemyShotsRef.current = nextEnemyShots;
      setEnemyShots(nextEnemyShots);

      const totalAiHits = Object.values(nextEnemyShots).filter((v) => v === 'hit').length;
      if (totalAiHits >= myFleetRef.current.length) {
        setWinnerNum(2);
        setScores((s) => ({ ...s, opp: s.opp + 1 }));
        setBanner('AI SANK YOUR FLEET!');
        arcadeSfx.crash();
      } else if (isHit) {
        arcadeSfx.crash();
        setBanner('AI SCORED A HIT — AI FIRES AGAIN!');
        // Trigger effect re-run via enemyShots update while keeping turnNum = 2
      } else {
        arcadeSfx.wall();
        setTurnNum(1);
        setBanner('YOUR TURN — TAP RADAR TO FIRE!');
      }
    }, 650);
    return () => clearTimeout(aiTimerRef.current);
  }, [isDuo, battleLive, turnNum, enemyShots]);

  // Duo Socket Synchronization
  useEffect(() => {
    if (!socket || !isDuo) return undefined;
    const onEvent = (payload) => {
      if (payload?.gameId !== 'radar-fleet') return;

      if (payload.type === 'ready') {
        setPartnerReady(true);
        arcadeSfx.cue();
      } else if (payload.type === 'fire' && typeof payload.cell === 'number') {
        const cell = payload.cell;
        const isHit = myFleetRef.current.includes(cell);
        const nextEnemy = {
          ...enemyShotsRef.current,
          [cell]: isHit ? 'hit' : 'miss',
        };
        enemyShotsRef.current = nextEnemy;
        setEnemyShots(nextEnemy);

        const sunkAll =
          Object.values(nextEnemy).filter((v) => v === 'hit').length >=
          myFleetRef.current.length;

        socket.emit('arcade:event', {
          gameId: 'radar-fleet',
          type: 'fire_ack',
          cell,
          isHit,
          sunkAll,
        });

        if (sunkAll) {
          setWinnerNum(partnerNum);
          setScores((s) => ({ ...s, opp: s.opp + 1 }));
          setBanner(`${partnerLabel} SANK YOUR FLEET!`);
          arcadeSfx.crash();
        } else if (isHit) {
          arcadeSfx.crash();
          triggerHaptic(35);
          setBanner(`${partnerLabel} HIT YOUR SHIP! BONUS SHOT!`);
        } else {
          arcadeSfx.wall();
          setTurnNum(myNum);
          setBanner('YOUR TURN — FIRE TORPEDO!');
        }
      } else if (payload.type === 'fire_ack' && typeof payload.cell === 'number') {
        setAwaitingShotAck(false);
        setMyShots((prev) => ({
          ...prev,
          [payload.cell]: payload.isHit ? 'hit' : 'miss',
        }));

        if (payload.sunkAll) {
          setWinnerNum(myNum);
          setScores((s) => ({ ...s, me: s.me + 1 }));
          setBanner(`VICTORY! YOU FOUND ${partnerLabel}'S FLEET!`);
          arcadeSfx.win();
          triggerHaptic([35, 50, 80]);
        } else if (payload.isHit) {
          arcadeSfx.goal();
          triggerHaptic([25, 40]);
          setBanner('DIRECT HIT! 🔥 FIRE BONUS SHOT!');
        } else {
          arcadeSfx.wall();
          setTurnNum(partnerNum);
          setBanner(`SPLASH MISS — ${partnerLabel}'S TURN`);
        }
      } else if (payload.type === 'rematch') {
        resetBattle(false);
      }
    };
    socket.on('arcade:event', onEvent);
    return () => socket.off('arcade:event', onEvent);
  }, [socket, isDuo, myNum, partnerNum, partnerLabel, resetBattle]);

  const handleLockReady = () => {
    tactileSfx.vaultUnlock();
    setMyReady(true);
    setBanner(
      !isDuo || partnerReady
        ? turnNum === myNum
          ? 'YOUR TURN — TAP ENEMY RADAR!'
          : `${partnerLabel} FIRES FIRST...`
        : `WAITING FOR ${partnerLabel} TO LOCK FLEET...`
    );
    if (isDuo && socket) {
      socket.emit('arcade:event', { gameId: 'radar-fleet', type: 'ready' });
    }
  };

  const handleFireRadar = (cell) => {
    if (!battleLive || turnNum !== myNum || awaitingShotAck) return;
    if (myShots[cell]) return;

    if (!isDuo) {
      const isHit = aiFleet.includes(cell);
      const nextShots = { ...myShots, [cell]: isHit ? 'hit' : 'miss' };
      setMyShots(nextShots);
      const totalHits = Object.values(nextShots).filter((v) => v === 'hit').length;

      if (totalHits >= aiFleet.length) {
        setWinnerNum(1);
        setScores((s) => ({ ...s, me: s.me + 1 }));
        setBanner('VICTORY! ALL AI SHIPS SUNK!');
        arcadeSfx.win();
        triggerHaptic([35, 50, 80]);
      } else if (isHit) {
        arcadeSfx.goal();
        triggerHaptic([25, 40]);
        setBanner('DIRECT HIT! 🔥 BONUS SHOT — FIRE AGAIN!');
      } else {
        arcadeSfx.wall();
        setTurnNum(2);
        setBanner('MISS — AI SCANNING...');
      }
    } else if (socket) {
      setAwaitingShotAck(true);
      socket.emit('arcade:event', {
        gameId: 'radar-fleet',
        type: 'fire',
        cell,
      });
    }
  };

  const handleRematch = () => {
    tactileSfx.dockTick();
    resetBattle(false);
    if (isDuo && socket) {
      socket.emit('arcade:event', { gameId: 'radar-fleet', type: 'rematch' });
    }
  };

  return (
    <div className="flex h-full w-full max-w-lg flex-col items-center justify-between p-1.5 sm:p-3 select-none overflow-y-auto no-scrollbar">
      {/* Tactical Status Header */}
      <div className="flex w-full items-center justify-between gap-2 rounded-xl border border-white/10 bg-zinc-900/90 px-3 py-1.5 text-[11px]">
        <span className="inline-flex items-center gap-1.5 font-mono font-bold uppercase text-[#00F0FF] truncate">
          <Crosshair className="h-3.5 w-3.5 shrink-0" />
          {banner}
        </span>
        {myReady && !partnerReady && isDuo && (
          <span className="text-[10px] text-amber-300 animate-pulse shrink-0">Waiting...</span>
        )}
      </div>

      {/* Main Arena: Setup Fleet Grid OR Dual Attack/Defense Radar */}
      {!myReady ? (
        <div className="my-auto flex flex-col items-center gap-3 py-1">
          <p className="text-xs text-zinc-300 text-center">
            Your hidden 3-ship fleet (7 tiles). Shuffle until you like your formation!
          </p>
          <div className="grid grid-cols-6 gap-1.5 w-56 sm:w-64 aspect-square p-2 rounded-2xl border border-[#00F0FF]/30 bg-[#061018]">
            {Array.from({ length: TOTAL_CELLS }).map((_, idx) => {
              const hasShip = myFleet.includes(idx);
              return (
                <div
                  key={idx}
                  className={`rounded-lg border transition-all ${
                    hasShip
                      ? 'border-rose-400 bg-gradient-to-br from-[#FF7B54] to-[#E11D48] shadow-[0_0_10px_rgba(225,29,72,0.5)]'
                      : 'border-cyan-500/15 bg-cyan-950/25'
                  }`}
                />
              );
            })}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                tactileSfx.dockTick();
                setMyFleet(generateRandomFleet());
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20 active:scale-95"
            >
              <Shuffle className="h-3.5 w-3.5" />
              Shuffle
            </button>
            <button
              type="button"
              onClick={handleLockReady}
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#FF7B54] to-[#E11D48] px-5 py-2 text-xs font-bold text-white shadow-lg active:scale-95"
            >
              <ShieldCheck className="h-4 w-4" />
              Lock Fleet Ready
            </button>
          </div>
        </div>
      ) : (
        <div className="my-auto flex flex-col sm:flex-row items-center justify-center gap-3 w-full py-1">
          {/* Primary Target Radar (Tap to Fire!) */}
          <div className="flex flex-col items-center gap-1">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-rose-300">
              🎯 {isDuo ? `${partnerLabel}'S WATERS` : 'AI RADAR'} (TAP TO FIRE)
            </span>
            <div className="grid grid-cols-6 gap-1.5 w-52 sm:w-56 aspect-square p-2 rounded-2xl border border-rose-400/35 bg-[#090D16] shadow-xl">
              {Array.from({ length: TOTAL_CELLS }).map((_, idx) => {
                const status = myShots[idx]; // 'hit' | 'miss' | undefined
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={!battleLive || turnNum !== myNum || Boolean(status)}
                    onClick={() => handleFireRadar(idx)}
                    className={`flex items-center justify-center rounded-lg border text-xs font-bold transition-all active:scale-90 ${
                      status === 'hit'
                        ? 'border-rose-400 bg-rose-500/35 text-amber-300 shadow-[0_0_12px_rgba(244,63,94,0.6)]'
                        : status === 'miss'
                        ? 'border-white/5 bg-white/[0.03] text-cyan-500/50'
                        : turnNum === myNum && battleLive
                        ? 'border-cyan-400/25 bg-cyan-950/35 hover:border-rose-400 hover:bg-rose-500/20 cursor-crosshair'
                        : 'border-white/10 bg-white/[0.02] opacity-75'
                    }`}
                  >
                    {status === 'hit' ? '🔥' : status === 'miss' ? '•' : ''}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mini Home Fleet Defense Monitor */}
          <div className="flex flex-col items-center gap-1">
            <span className="font-mono text-[9px] uppercase tracking-wider text-zinc-400">
              🛡️ YOUR FLEET
            </span>
            <div className="grid grid-cols-6 gap-1 w-28 sm:w-32 aspect-square p-1.5 rounded-xl border border-white/15 bg-black/60">
              {Array.from({ length: TOTAL_CELLS }).map((_, idx) => {
                const hasShip = myFleet.includes(idx);
                const shot = enemyShots[idx];
                return (
                  <div
                    key={idx}
                    className={`flex items-center justify-center rounded text-[8px] ${
                      shot === 'hit'
                        ? 'bg-red-600 text-white'
                        : hasShip
                        ? 'bg-emerald-500/60'
                        : shot === 'miss'
                        ? 'bg-white/15'
                        : 'bg-white/[0.04]'
                    }`}
                  >
                    {shot === 'hit' ? '✕' : ''}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Footer / Rematch */}
      {winnerNum ? (
        <button
          type="button"
          onClick={handleRematch}
          className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#FF7B54] to-[#E11D48] px-5 py-2 text-xs font-bold text-white shadow-lg active:scale-95"
        >
          <Play className="h-3.5 w-3.5" />
          New Naval Battle
        </button>
      ) : (
        <p className="text-[10px] text-zinc-400 text-center">
          <Flame className="inline h-3 w-3 text-amber-400 mr-1" />
          Bonus Rule: Every Direct Hit grants an immediate extra shot!
        </p>
      )}
    </div>
  );
};

export default BattleshipGame;
