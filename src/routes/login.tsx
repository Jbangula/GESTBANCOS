import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Eye, EyeOff } from "lucide-react";
import { authClient } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { requestPasswordReset, resolveLoginIdentifier } from "@/lib/agente/api";
import { errorText, usePublicMeta } from "@/lib/agente/hooks";
import { Logo } from "@/components/logo";
import { ThemeQuickToggle } from "@/components/theme";
import { markSessionActive, readLockEmail } from "@/lib/agente/idle";
import { readRememberedTenant, rememberTenant, readTenantPath, type TenantPath } from "@/lib/agente/tenant";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { empresa?: string; utilizador?: string; motivo?: string } => ({
    empresa: typeof search.empresa === "string" ? search.empresa : undefined,
    utilizador: typeof search.utilizador === "string" ? search.utilizador : undefined,
    motivo: typeof search.motivo === "string" ? search.motivo : undefined,
  }),
  component: LoginPage,
});

function LoginPage() {
  const { user, isPending } = useCurrentUserState();
  const meta = usePublicMeta();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [idleNotice, setIdleNotice] = useState(false);
  const [tenant, setTenant] = useState<TenantPath | null>(null);

  useEffect(() => {
    const saved = readLockEmail();
    const params = new URLSearchParams(window.location.search);
    const pathTenant = readTenantPath();
    const queryTenant = params.get("empresa") && params.get("utilizador")
      ? { companySlug: params.get("empresa")!, username: params.get("utilizador")! }
      : null;
    const remembered = pathTenant ?? queryTenant ?? readRememberedTenant();
    if (saved) setIdentifier(saved);
    else if (remembered) setIdentifier(remembered.username);
    if (remembered) setTenant(remembered);
    setIdleNotice(params.get("motivo") === "inactivo");
  }, []);

  if (isPending) {
    return (
      <main className="grid min-h-screen place-items-center p-6">
        <p className="hint">A confirmar a sessão…</p>
      </main>
    );
  }
  if (user) return <Navigate to="/" />;

  async function enter(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const resolved = await resolveLoginIdentifier({ data: { identifier, companySlug: tenant?.companySlug } });
      const result = await authClient.signIn.email({
        email: resolved.email,
        password,
      });
      if (result.error || !result.data?.token) {
        const raw = result.error?.message ?? "";
        toast.error(/invalid email or password/i.test(raw) ? "Email ou palavra-passe incorrectos." : "Não foi possível entrar.");
        return;
      }
      sessionStorage.setItem("grok-auth.bearer-token", result.data.token);
      if (tenant) rememberTenant({ companySlug: tenant.companySlug, username: identifier.trim().toLowerCase() });
      markSessionActive();
      await authClient.getSession();
      window.location.assign("/");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function askReset(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const resolved = await resolveLoginIdentifier({ data: identifier });
      await requestPasswordReset({ data: resolved.email });
      toast.success("Se a conta existir, o administrador foi avisado para definir uma nova palavra-passe.");
      setResetMode(false);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  const company = meta.data?.companyName ?? "Agente Bancário";

  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <section className="ledger flex flex-col justify-between gap-10 p-8 sm:p-12">
        <div>
          <Logo variant="lockup" className="w-52" />
          <p className="mt-4 text-lg font-semibold text-on-navy">{company}</p>
        </div>
        <div className="max-w-md py-10">
          <h1 className="text-4xl text-on-navy sm:text-5xl">Movimentos, rendimento e fecho do dia.</h1>
          <p className="mt-4 text-on-navy/80">
            Cada operação conta a partir do tarifário. O administrador cria a equipa e partilha este acesso.
          </p>
        </div>
        <p className="text-sm text-baby">Sessão protegida · dados por perfil</p>
      </section>
      <section className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md">
          <div className="mb-6 flex items-center justify-between gap-3">
            <h2 className="text-3xl">{resetMode ? "Restaurar palavra-passe" : "Entrar"}</h2>
            <ThemeQuickToggle />
          </div>
          <p className="hint mt-2">
            {resetMode
              ? "O administrador recebe o pedido e define uma palavra-passe nova."
              : idleNotice
                ? "A sessão terminou após 15 minutos sem actividade. Introduza a palavra-passe para continuar."
                : "Use o email ou o nome de utilizador criado pelo administrador."}
          </p>
          <form className="mt-6 grid gap-3" onSubmit={resetMode ? askReset : enter}>
            <label>
              <span className="label">Email ou nome de utilizador</span>
              <input className="field" type="text" autoComplete="username" value={identifier} onChange={(event) => setIdentifier(event.target.value)} required />
            </label>
            {!resetMode && (
              <label>
                <span className="label">Palavra-passe</span>
                <div className="relative">
                  <input className="field pr-12" type={showPassword ? "text" : "password"} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-xl p-2 text-muted hover:bg-canvas"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={showPassword ? "Ocultar palavra-passe" : "Mostrar palavra-passe"}
                    title={showPassword ? "Ocultar palavra-passe" : "Mostrar palavra-passe"}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>
            )}
            <button className="btn btn-primary mt-2" type="submit" disabled={busy}>
              {busy ? "A aguardar…" : resetMode ? "Pedir restauração" : "Entrar"}
            </button>
          </form>
          <button type="button" className="mt-4 text-sm font-semibold text-baby-deep" onClick={() => setResetMode((value) => !value)}>
            {resetMode ? "Voltar à entrada" : "Restaurar palavra-passe"}
          </button>
          <p className="mt-6 text-sm text-muted">
            <Link to="/android" className="font-semibold text-baby-deep">
              Instalar a aplicação Android
            </Link>
          </p>
          {meta.data?.masterHint && meta.data.masterEmail && meta.data.masterPassword && (
            <div className="card mt-6 bg-baby/40 p-4">
              <p className="font-semibold">Acesso inicial do administrador</p>
              <p className="hint mt-1">Altere esta palavra-passe assim que entrar. Depois deixa de aparecer aqui.</p>
              <p className="mt-3 text-sm">Email</p>
              <p className="font-semibold">{meta.data.masterEmail}</p>
              <p className="mt-2 text-sm">Palavra-passe</p>
              <p className="num font-semibold">{meta.data.masterPassword}</p>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
