import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Smartphone } from "lucide-react";

type InstallPrompt = Event & { prompt: () => Promise<void> };

function useSiteOrigin() {
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  return origin;
}

export function AndroidInstall({ compact = false }: { compact?: boolean }) {
  const origin = useSiteOrigin();
  const intent = origin ? `agentebai://open?url=${encodeURIComponent(origin)}` : "";
  const [install, setInstall] = useState<InstallPrompt | null>(null);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstall(event as InstallPrompt);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  async function copy() {
    if (!origin) return;
    try {
      await navigator.clipboard.writeText(origin);
      toast.success("Endereço copiado.");
    } catch {
      toast.message(origin);
    }
  }

  return (
    <div className="grid gap-4">
      <p className={compact ? "hint" : "text-sm leading-relaxed"}>
        A aplicação Android abre esta mesma consola. Entra com o email que já tem — não há outra conta nem outra base de dados.
      </p>
      {!compact && (
        <ol className="grid gap-2 text-sm leading-relaxed">
          <li>
            <strong>1.</strong> Descarregue o APK neste telemóvel e abra o ficheiro. O Android pede permissão para instalar
            fora da Play Store — aceite apenas este ficheiro, descarregado daqui.
          </li>
          <li>
            <strong>2.</strong> Toque em «Abrir na aplicação». No primeiro ecrã, confirme o endereço e toque em «Abrir consola».
          </li>
          <li>
            <strong>3.</strong> Entre com o mesmo email e palavra-passe. A sessão da aplicação é independente da do browser.
          </li>
        </ol>
      )}
      <div className="flex flex-wrap gap-2">
        <a className="btn btn-primary" href="/agente-bai.apk" download="Agente-BAI.apk">
          <Smartphone size={16} /> Descarregar APK
        </a>
        {intent ? (
          <a className="btn btn-baby" href={intent}>
            Abrir na aplicação
          </a>
        ) : null}
        {install ? (
          <button type="button" className="btn btn-ghost" onClick={() => void install.prompt()}>
            Atalho no ecrã
          </button>
        ) : null}
      </div>
      <div>
        <span className="label">Endereço desta consola</span>
        <div className="flex gap-2">
          <p className="field min-w-0 flex-1 truncate">{origin || "A obter o endereço…"}</p>
          <button type="button" className="btn btn-ghost shrink-0" onClick={() => void copy()} disabled={!origin}>
            Copiar
          </button>
        </div>
        <p className="hint mt-2">Se a aplicação não abrir sozinha, cole este endereço no primeiro ecrã.</p>
      </div>
      <p className="hint">
        Já instalou e quer mudar de endereço?{" "}
        <a className="font-semibold text-baby-deep" href="/android?redefinir-aplicacao=1">
          Redefinir dentro da aplicação
        </a>
        . No browser, esta página mantém-se.
      </p>
    </div>
  );
}
