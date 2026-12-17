import { RULES_TEXT } from "@/lib/mm/rules";

function depth(line: string): number {
  if (/^\d+\.\d+/.test(line)) return 2;
  if (/^\d+\.\s/.test(line)) return 1;
  return 0;
}

export function RulesText() {
  const lines = RULES_TEXT.split("\n");
  return (
    <div className="space-y-2 text-sm leading-relaxed text-ink">
      {lines.map((line, index) => {
        const level = depth(line);
        const heading = level === 0 && index === 0;
        return (
          <p
            key={`${index}-${line.slice(0, 12)}`}
            className={heading ? "font-display text-2xl text-pine" : level === 1 ? "pt-3 font-semibold text-pine" : ""}
            style={level === 2 ? { paddingLeft: "1rem" } : level === 0 && index > 0 ? { paddingLeft: "1rem" } : undefined}
          >
            {line}
          </p>
        );
      })}
    </div>
  );
}
