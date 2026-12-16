import { Moon, Sun } from "lucide-react";
import { applyTheme, useTheme, type ThemeChoice } from "./theme-state";

const OPTIONS: { id: ThemeChoice; label: string }[] = [
  { id: "light", label: "Claro" },
  { id: "dark", label: "Escuro" },
  { id: "system", label: "Sistema" },
];

export function ThemeChooser() {
  const { choice, setChoice } = useTheme();
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Tema">
      {OPTIONS.map((option) => {
        const selected = choice === option.id;
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={selected}
            className={`btn ${selected ? "btn-primary" : "btn-ghost"}`}
            onClick={() => setChoice(option.id)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function ThemeQuickToggle({ tone = "surface" }: { tone?: "surface" | "ledger" }) {
  return (
    <button
      type="button"
      className={tone === "ledger" ? "btn btn-ghost self-start border-on-navy/30 px-3 text-on-navy" : "btn btn-ghost px-3"}
      aria-label="Alternar tema claro ou escuro"
      onClick={() => {
        const dark = document.documentElement.dataset.theme === "dark";
        applyTheme(dark ? "light" : "dark");
      }}
    >
      <span className="theme-icon-sun">
        <Sun size={18} />
      </span>
      <span className="theme-icon-moon">
        <Moon size={18} />
      </span>
    </button>
  );
}
