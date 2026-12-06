import { useEffect, useRef, useState } from "react";
import type { Meditation } from "@/lib/mm/meditations";
import { Btn } from "./ui";

function clock(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function BreathSession({ item, onClose, onDone }: { item: Meditation; onClose: () => void; onDone?: () => void }) {
  const [running, setRunning] = useState(true);
  const [done, setDone] = useState(false);
  const [sound, setSound] = useState(false);
  const [phaseName, setPhaseName] = useState(item.phases[0]?.name ?? "");
  const [hint, setHint] = useState(item.phases[0]?.hint ?? item.blurb);
  const [scale, setScale] = useState(item.phases[0]?.scale ?? 1);
  const [phaseMs, setPhaseMs] = useState(item.phases[0]?.ms ?? 1000);
  const [left, setLeft] = useState(item.totalMs);
  const [reduced, setReduced] = useState(false);
  const soundRef = useRef(false);
  const audioRef = useRef<AudioContext | null>(null);
  const noted = useRef(false);
  soundRef.current = sound;

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setReduced(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    if (!done || noted.current) return;
    noted.current = true;
    onDone?.();
  }, [done, onDone]);

  useEffect(() => {
    if (!running || done) return;
    const phases = item.phases;
    let phase = 0;
    let into = 0;
    let total = 0;
    const step = 200;
    const chime = () => {
      if (!soundRef.current) return;
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = audioRef.current ?? new Ctx();
      audioRef.current = ctx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 196;
      gain.gain.value = 0.03;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
      osc.stop(ctx.currentTime + 0.4);
    };
    const id = window.setInterval(() => {
      into += step;
      total += step;
      if (into >= phases[phase].ms) {
        into = 0;
        phase = (phase + 1) % phases.length;
        const next = phases[phase];
        setPhaseName(next.name);
        setHint(next.hint ?? item.blurb);
        setScale(next.scale);
        setPhaseMs(next.ms);
        chime();
      }
      setLeft(Math.max(0, item.totalMs - total));
      if (total >= item.totalMs) {
        setRunning(false);
        setDone(true);
        window.clearInterval(id);
      }
    }, step);
    return () => window.clearInterval(id);
  }, [running, done, item]);

  useEffect(() => {
    return () => {
      void audioRef.current?.close();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-cream px-6 text-center text-ink">
      <div className="w-full max-w-sm space-y-6">
        <p className="text-xs font-semibold tracking-widest text-gold-deep uppercase">{item.title}</p>
        <div className="grid place-items-center">
          <div
            className="breath-orb grid h-56 w-56 place-items-center rounded-full bg-pine-soft"
            style={{
              transform: `scale(${reduced ? 1 : scale})`,
              transitionProperty: "transform",
              transitionDuration: reduced ? "0ms" : `${phaseMs}ms`,
              transitionTimingFunction: "ease-in-out",
            }}
          >
            <div className="grid h-36 w-36 place-items-center rounded-full bg-pine text-cream">
              <div>
                <p className="font-display text-2xl">{done ? "Тихо" : phaseName}</p>
                <p className="tabular-nums text-sm text-dawn">{clock(left)}</p>
              </div>
            </div>
          </div>
        </div>
        <p className="min-h-12 text-sm text-muted">{done ? "Можно возвращаться в круг." : hint}</p>
        <div className="flex flex-wrap justify-center gap-2">
          {!done ? (
            <Btn tone="ghost" onClick={() => setRunning((value) => !value)}>
              {running ? "Пауза" : "Дальше"}
            </Btn>
          ) : null}
          <Btn tone="ghost" aria-pressed={sound} onClick={() => setSound((value) => !value)}>
            {sound ? "Тон включён" : "Тихий тон"}
          </Btn>
          <Btn onClick={onClose}>{done ? "Закрыть" : "Выйти"}</Btn>
        </div>
      </div>
    </div>
  );
}
