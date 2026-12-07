import React, { useState } from 'react';
import {
  HeartPulse,
  Sun,
  Moon,
  LogOut,
  Shield,
  ShieldOff,
  Check,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useSocket } from '../../contexts/SocketContext';
import { useTheme } from '../../contexts/ThemeContext';
import { tactileSfx, triggerHaptic } from '../../utils/tactileSfx';

const DynamicIsland = ({ partnerRole = 'HER', onTriggerPanic, callActive = false }) => {
  const { minimizeShield, toggleMinimizeShield } = useAuth();
  const { partnerStatus, triggerThinkingOfYou } = useSocket();
  const { theme, cycleVaultTheme } = useTheme();
  const [pulseFeedback, setPulseFeedback] = useState(false);

  const isOnline = partnerStatus === 'online' || partnerStatus === 'typing';
  const isTyping = partnerStatus === 'typing';

  const handleSendPulse = () => {
    setPulseFeedback(true);
    tactileSfx.heartbeat();
    triggerHaptic([35, 70, 45]);
    triggerThinkingOfYou();
    setTimeout(() => setPulseFeedback(false), 1250);
  };

  return (
    <div className="fixed top-[max(env(safe-area-inset-top,0px),8px)] left-1/2 -translate-x-1/2 z-40 w-[96vw] max-w-xl px-1 pointer-events-none">
      <div className="liquid-glass-pill pointer-events-auto flex items-center justify-between gap-1.5 sm:gap-2 rounded-full border border-white/15 bg-black/85 px-2.5 sm:px-3.5 py-1.5 backdrop-blur-2xl">
        {/* Partner Live Presence Capsule */}
        <div className="flex items-center gap-2 pl-1 shrink-0">
          <span className="relative flex h-2.5 w-2.5">
            {isOnline && (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-65" />
            )}
            <span
              className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                isOnline
                  ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                  : 'bg-zinc-500'
              }`}
            />
          </span>
          <div className="flex items-baseline gap-1.5">
            <span className="text-xs font-semibold tracking-wide text-white">
              {partnerRole === 'HER' ? 'Her' : 'Him'}
            </span>
            <span className="hidden xs:inline font-mono text-[9px] uppercase tracking-wider text-zinc-400">
              {callActive
                ? 'In Call'
                : isTyping
                ? 'Typing...'
                : isOnline
                ? 'Live'
                : 'Away'}
            </span>
          </div>
        </div>

        {/* Tactile Hardware Action Pills */}
        <div className="flex items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={() => {
              tactileSfx.dockTick();
              toggleMinimizeShield();
            }}
            title={
              minimizeShield === 'auto'
                ? 'App switch auto-hides to CraveBook (tap for Hold mode)'
                : 'Stay unlocked while switching apps (tap for Auto-hide)'
            }
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-all active:scale-95 ${
              minimizeShield === 'auto'
                ? 'bg-amber-500/20 text-amber-200 border border-amber-400/35'
                : 'bg-white/10 text-zinc-200 hover:bg-white/15 border border-transparent'
            }`}
          >
            {minimizeShield === 'auto' ? (
              <Shield className="h-3 w-3" />
            ) : (
              <ShieldOff className="h-3 w-3 opacity-80" />
            )}
            <span className="hidden xs:inline">
              {minimizeShield === 'auto' ? 'Auto' : 'Hold'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleSendPulse}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-all active:scale-95 ${
              pulseFeedback
                ? 'bg-gradient-to-r from-[#FF7B54] to-[#E11D48] text-white shadow-[0_0_16px_rgba(225,29,72,0.6)]'
                : 'bg-rose-500/15 text-rose-300 border border-rose-500/25 hover:bg-rose-500/25'
            }`}
            title="Send Thinking-of-You Heartbeat Pulse"
          >
            {pulseFeedback ? (
              <Check className="h-3 w-3" />
            ) : (
              <HeartPulse className="h-3 w-3" />
            )}
            <span className="hidden sm:inline">{pulseFeedback ? 'Sent' : 'Pulse'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              tactileSfx.dockTick();
              cycleVaultTheme();
            }}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-zinc-200 hover:bg-white/20 transition-colors active:scale-95"
            title={theme === 'amoled' ? 'Switch to Midnight Glass' : 'Switch to Pure AMOLED'}
            aria-label="Toggle Vault theme"
          >
            {theme === 'amoled' ? (
              <Sun className="h-3.5 w-3.5 text-amber-300" />
            ) : (
              <Moon className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onTriggerPanic}
            className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm transition-all active:scale-95"
            title="Instant Alibi Switch to CraveBook (keeps Resume Savepoint)"
          >
            <LogOut className="h-3 w-3" />
            <span>Exit</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default DynamicIsland;
