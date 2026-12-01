const STAGES = [
  { min: 90, src: "/tree/star.jpg" },
  { min: 70, src: "/tree/lights.jpg" },
  { min: 50, src: "/tree/garland.jpg" },
  { min: 30, src: "/tree/tinsel.jpg" },
  { min: 8, src: "/tree/baubles.jpg" },
  { min: 0, src: "/tree/bare.jpg" },
] as const;

export function Tree({ progress, className = "" }: { progress: number; className?: string }) {
  const p = Math.max(0, Math.min(100, progress));
  const stage = STAGES.find((item) => p >= item.min) ?? STAGES[STAGES.length - 1];
  return (
    <div className={`tree-sky ${className}`}>
      <img src={stage.src} alt={`Ёлка группы, ${p} процентов`} className="block h-auto w-full" />
    </div>
  );
}
