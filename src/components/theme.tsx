import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

export type ThemeChoice = "light" | "dark" | "system";

const KEY = "agente-theme";

export const THEME_BOOT = `(function(){
  var KEY="agente-theme";
  function choice(){
    try {
      var v=localStorage.getItem(KEY);
      if(v==="light"||v==="dark"||v==="system") return v;
    } catch(e) {}
    return "system";
  }
  function themeFor(c){
    var dark=c==="dark"||(c!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);
    return dark?"dark":"light";
  }
  function apply(){
    var c=choice();
    var theme=themeFor(c);
    var el=document.documentElement;
    if(el.getAttribute("data-theme")!==theme) el.setAttribute("data-theme", theme);
    el.setAttribute("data-theme-choice", c);
    el.style.colorScheme=theme;
    var meta=document.querySelector('meta[name="theme-color"]');
    if(meta) meta.setAttribute("content", theme==="dark"?"#0b1726":"#0c2d74");
  }
  apply();
  document.addEventListener("DOMContentLoaded", apply);
  try {
    new MutationObserver(apply).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});
  } catch(e) {}
  try {
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", apply);
  } catch(e) {}
})();`;

function readChoice(): ThemeChoice {
  try {
    const value = localStorage.getItem(KEY);
    if (value === "light" || value === "dark" || value === "system") return value;
  } catch {
    /* ignore */
  }
  return "system";
}

export function resolveTheme(choice: ThemeChoice): "light" | "dark" {
  if (choice === "light" || choice === "dark") return choice;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyTheme(choice: ThemeChoice) {
  const resolved = resolveTheme(choice);
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.themeChoice = choice;
  document.documentElement.style.colorScheme = resolved;
  localStorage.setItem(KEY, choice);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", resolved === "dark" ? "#0b1726" : "#0c2d74");
  window.dispatchEvent(new Event("agente-theme"));
}

export function useTheme() {
  const [choice, setChoiceState] = useState<ThemeChoice>("system");
  const [resolved, setResolved] = useState<"light" | "dark">("light");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const sync = () => {
      const next = readChoice();
      setChoiceState(next);
      setResolved(resolveTheme(next));
      setReady(true);
    };
    sync();
    window.addEventListener("agente-theme", sync);
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", sync);
    return () => {
      window.removeEventListener("agente-theme", sync);
      media.removeEventListener("change", sync);
    };
  }, []);

  return {
    choice,
    resolved,
    ready,
    setChoice: (next: ThemeChoice) => {
      applyTheme(next);
      setChoiceState(next);
      setResolved(resolveTheme(next));
      setReady(true);
    },
  };
}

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
