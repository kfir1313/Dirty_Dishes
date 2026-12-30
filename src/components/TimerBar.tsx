import React, { useEffect } from 'react';
import { Pause, Play, Plus, Timer, X } from 'lucide-react';

export interface ActiveTimer {
  id: string;
  label: string;
  remaining: number;
  running: boolean;
}

interface TimerBarProps {
  timers: ActiveTimer[];
  onToggle: (id: string) => void;
  onAddMinute: (id: string) => void;
  onRemove: (id: string) => void;
}

function playChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.15, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.55);
    });
  } catch {
    // Audio context blocked or unsupported
  }
}

function formatClock(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const TimerBar: React.FC<TimerBarProps> = ({ timers, onToggle, onAddMinute, onRemove }) => {
  useEffect(() => {
    const justFinished = timers.some((t) => t.remaining === 0 && !t.running);
    if (justFinished) {
      playChime();
    }
  }, [timers]);

  if (timers.length === 0) return null;

  return (
    <div className="no-print fixed right-4 bottom-4 z-40 flex flex-col gap-2 sm:right-6 sm:bottom-6">
      {timers.map((t) => {
        const done = t.remaining === 0;
        return (
          <div
            key={t.id}
            className={`flex items-center gap-3 rounded-2xl border px-4 py-3 shadow-lg transition ${
              done
                ? 'animate-pulse border-[#C85A32] bg-[#C85A32] text-white'
                : 'border-[#E8E0D5] bg-white text-[#1E1915]'
            }`}
          >
            <Timer className={`h-4 w-4 shrink-0 ${done ? 'text-white' : 'text-[#C85A32]'}`} />
            <div className="min-w-[90px]">
              <div className="text-xs opacity-75">{t.label}</div>
              <div className="font-mono text-lg font-bold leading-tight">
                {done ? 'Done!' : formatClock(t.remaining)}
              </div>
            </div>
            <div className="flex items-center gap-1">
              {!done && (
                <button
                  type="button"
                  onClick={() => onToggle(t.id)}
                  className="rounded-lg p-1.5 hover:bg-black/5"
                  title={t.running ? 'Pause' : 'Resume'}
                >
                  {t.running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </button>
              )}
              <button
                type="button"
                onClick={() => onAddMinute(t.id)}
                className={`flex items-center gap-0.5 rounded-lg px-2 py-1 text-xs font-medium ${
                  done ? 'bg-white/20 hover:bg-white/30' : 'bg-[#FAF7F2] hover:bg-[#EFE8DD]'
                }`}
                title="Add 1 minute"
              >
                <Plus className="h-3 w-3" />
                1m
              </button>
              <button
                type="button"
                onClick={() => onRemove(t.id)}
                className="rounded-lg p-1.5 opacity-70 hover:opacity-100"
                title="Dismiss timer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};
