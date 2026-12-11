import { useState } from "react";
import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import {
  Files,
  LayoutDashboard,
  LogOut,
  Menu,
  Scale,
  Settings,
  Share2,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { signOut } from "@/lib/auth/client";
import { hasGateSessionMarker } from "@/lib/auth/gate-session-marker";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { roleLabel } from "@/lib/agente/format";
import { errorText, useMe } from "@/lib/agente/hooks";
import type { MeOk, Permission, Role } from "@/lib/agente/types";
import { Logo } from "./logo";
import { ThemeQuickToggle } from "./theme";
import { IdleSession } from "./idle-session";
import { toast } from "sonner";

const NAV: {
  to: string;
  label: string;
  icon: typeof Files;
  roles: Role[];
  permission?: Permission;
}[] = [
  { to: "/", label: "Painel", icon: LayoutDashboard, roles: ["admin", "supervisor", "agente"] },
  { to: "/relatorios", label: "Relatórios", icon: Files, roles: ["admin", "supervisor", "agente"] },
  {
    to: "/reconciliacao",
    label: "Reconciliação",
    icon: Scale,
    roles: ["admin", "supervisor", "agente"],
  },
  {
    to: "/movimentos",
    label: "Movimentos",
    icon: SlidersHorizontal,
    roles: ["admin", "supervisor", "agente"],
    permission: "manageMovements",
  },
  {
    to: "/equipa",
    label: "Equipa",
    icon: Users,
    roles: ["admin", "supervisor", "agente"],
    permission: "manageTeam",
  },
  {
    to: "/definicoes",
    label: "Definições",
    icon: Settings,
    roles: ["admin", "supervisor", "agente"],
  },
];

async function shareLink(company: string) {
  const url = `${window.location.origin}/login`;
  try {
    if (navigator.share) {
      await navigator.share({ title: company, text: "Acesso à consola de movimentos", url });
      return;
    }
    await navigator.clipboard.writeText(url);
    toast.success("Link de acesso copiado.");
  } catch {
    toast.message(url);
  }
}

export function AppFrame() {
  const { user, isPending } = useCurrentUserState();
  const me = useMe(!isPending && !!user);
  const [open, setOpen] = useState(false);
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  if (isPending || (user && me.isPending))
    return (
      <main className="grid min-h-screen place-items-center p-6">
        <div className="card w-full max-w-sm p-6">
          <Logo />
          <p className="mt-4 font-semibold">A abrir a consola…</p>
          <p className="hint mt-1">A confirmar a sessão e as permissões.</p>
        </div>
      </main>
    );
  if (!user) return <RedirectToSignIn />;
  if (me.isError) {
    const text = errorText(me.error);
    if (text.includes("sessão")) return <RedirectToSignIn />;
    return (
      <main className="grid min-h-screen place-items-center p-6">
        <div className="card max-w-md p-6">
          <h1 className="text-2xl">Não foi possível entrar</h1>
          <p className="hint mt-2">{text}</p>
        </div>
      </main>
    );
  }
  if (!me.data?.ok)
    return (
      <NoAccess
        email={me.data?.email ?? user.primaryEmail ?? ""}
        company={me.data?.companyName ?? "Agente"}
      />
    );

  const profile = me.data;
  const items = NAV.filter(
    (item) =>
      item.roles.includes(profile.role) &&
      (!item.permission ||
        profile.role === "admin" ||
        profile.permissions.includes(item.permission)),
  );
  const gate = hasGateSessionMarker();

  return (
    <div className="min-h-screen">
      <IdleSession email={profile.email} enabled={!gate} />

      {/* Top horizontal navigation */}
      <header className="no-print sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Logo />
            <div className="min-w-0 hidden sm:block">
              <p className="truncate text-sm font-semibold">{profile.companyName}</p>
              <p className="text-xs text-muted">{roleLabel(profile.role)}</p>
            </div>
          </div>

          {/* Desktop horizontal nav */}
          <nav className="ml-2 hidden min-w-0 flex-1 items-center gap-1 overflow-x-auto md:flex">
            {items.map((item) => {
              const active = item.to === "/" ? pathname === "/" : pathname.startsWith(item.to);
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex shrink-0 items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold transition-colors ${
                    active
                      ? "bg-primary text-primary-ink"
                      : "text-ink hover:bg-ghost-hover"
                  }`}
                >
                  <Icon size={16} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            <ThemeQuickToggle />
            <button
              type="button"
              className="btn btn-ghost hidden px-3 sm:inline-flex"
              title="Partilhar acesso"
              onClick={() => shareLink(profile.companyName)}
            >
              <Share2 size={16} />
            </button>
            {!gate && (
              <button
                type="button"
                className="btn btn-ghost px-3"
                aria-label="Terminar sessão"
                onClick={() => {
                  void signOut("/login").catch(() =>
                    toast.error("Não foi possível terminar a sessão."),
                  );
                }}
              >
                <LogOut size={18} />
              </button>
            )}
            {/* Mobile menu button */}
            <button
              type="button"
              className="btn btn-ghost px-3 md:hidden"
              onClick={() => setOpen(true)}
              aria-label="Abrir menu"
            >
              <Menu size={18} />
            </button>
          </div>
        </div>

        {/* Mobile horizontal scroll nav under header */}
        <nav className="flex gap-1 overflow-x-auto border-t border-line px-3 py-2 md:hidden">
          {items.map((item) => {
            const active = item.to === "/" ? pathname === "/" : pathname.startsWith(item.to);
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${
                  active
                    ? "bg-primary text-primary-ink"
                    : "bg-chip text-chip-ink"
                }`}
              >
                <Icon size={14} />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      {/* Mobile full drawer (extra actions) */}
      {open && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-navy/40"
            aria-label="Fechar menu"
            onClick={() => setOpen(false)}
          />
          <div className="ledger absolute inset-y-0 right-0 flex w-80 max-w-full flex-col p-5">
            <button
              type="button"
              className="btn btn-ghost mb-4 self-end border-on-navy/30 text-on-navy"
              onClick={() => setOpen(false)}
            >
              <X size={18} /> Fechar
            </button>
            <div className="flex items-center gap-3">
              <Logo />
              <div className="min-w-0">
                <p className="text-xs font-semibold tracking-[0.16em] text-baby">AGENTE</p>
                <p className="truncate text-base font-semibold text-on-navy">{profile.companyName}</p>
              </div>
            </div>
            <nav className="mt-6 grid gap-1">
              {items.map((item) => {
                const active = item.to === "/" ? pathname === "/" : pathname.startsWith(item.to);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setOpen(false)}
                    className={`flex min-h-11 items-center gap-3 rounded-2xl px-3 text-sm font-semibold ${
                      active ? "bg-baby text-navy" : "text-on-navy hover:bg-on-navy/10"
                    }`}
                  >
                    <Icon size={18} />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            <div className="mt-auto grid gap-3 pt-6">
              <Link
                to="/android"
                onClick={() => setOpen(false)}
                className="text-center text-sm font-semibold text-baby"
              >
                Aplicação Android
              </Link>
              <button
                type="button"
                className="btn btn-baby w-full"
                onClick={() => {
                  void shareLink(profile.companyName);
                  setOpen(false);
                }}
              >
                <Share2 size={16} /> Partilhar acesso
              </button>
              <div className="rounded-2xl bg-on-navy/10 p-3">
                <p className="truncate text-sm font-semibold text-on-navy">{profile.name}</p>
                <p className="truncate text-xs text-baby">{profile.email}</p>
                <p className="mt-1 text-xs text-on-navy/80">{roleLabel(profile.role)}</p>
              </div>
              {!gate && (
                <button
                  type="button"
                  className="btn btn-ghost w-full border-on-navy/30 text-on-navy"
                  onClick={() => {
                    void signOut("/login").catch(() => toast.error("Não foi possível sair."));
                  }}
                >
                  <LogOut size={16} /> Terminar sessão
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
        <Outlet />
      </main>
    </div>
  );
}

function NoAccess({ email, company }: { email: string; company: string }) {
  const gate = hasGateSessionMarker();
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <div className="card w-full max-w-lg p-6 sm:p-8">
        <Logo />
        <h1 className="mt-4 text-3xl">{company}</h1>
        <p className="mt-3 text-lg">Esta conta ainda não tem acesso.</p>
        <p className="hint mt-2">
          Só o administrador cria utilizadores. Peça para associar o email{" "}
          <strong>{email || "da sua sessão"}</strong> como agente ou supervisor.
        </p>
        {!gate && (
          <button
            type="button"
            className="btn btn-primary mt-6"
            onClick={() => void signOut("/login")}
          >
            Voltar à entrada
          </button>
        )}
      </div>
    </main>
  );
}
