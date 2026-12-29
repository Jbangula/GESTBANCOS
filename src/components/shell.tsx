import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import {
  Cloud,
  Files,
  LayoutDashboard,
  LogOut,
  Receipt,
  Scale,
  Settings,
  Share2,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { signOut } from "@/lib/auth/client";
import { hasGateSessionMarker } from "@/lib/auth/gate-session-marker";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { roleLabel } from "@/lib/agente/format";
import { errorText, useMe } from "@/lib/agente/hooks";
import type { Permission, Role } from "@/lib/agente/types";
import { Logo } from "./logo";
import { ThemeQuickToggle } from "./theme";
import { IdleSession } from "./idle-session";
import { NotificationsBell } from "./notifications-bell";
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
  { to: "/reconciliacao", label: "Reconciliação", icon: Scale, roles: ["admin", "supervisor", "agente"] },
  { to: "/despesas", label: "Despesas", icon: Receipt, roles: ["admin", "supervisor", "agente"] },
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
  { to: "/workspace", label: "Workspace", icon: Cloud, roles: ["admin", "supervisor"] },
  { to: "/definicoes", label: "Definições", icon: Settings, roles: ["admin", "supervisor", "agente"] },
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
      <header className="ledger no-print sticky top-0 z-30">
        <div className="mx-auto max-w-7xl px-3 py-3 sm:px-5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 shrink items-center gap-3">
              <Logo />
              <div className="min-w-0">
                <p className="text-xs font-semibold tracking-[0.12em] text-baby">{roleLabel(profile.role)}</p>
                <p className="max-w-48 truncate text-sm font-semibold text-on-navy sm:max-w-64">{profile.companyName}</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <NotificationsBell enabled={me.data?.ok === true} />
              <ThemeQuickToggle tone="ledger" />
              <Link to="/android" className="hidden rounded-xl px-2 py-2 text-sm font-semibold text-baby md:inline-flex">Android</Link>
              <button
                type="button"
                className="btn btn-baby min-h-10 px-3"
                aria-label="Partilhar acesso"
                title="Partilhar acesso"
                onClick={() => void shareLink(profile.companyName)}
              >
                <Share2 size={16} /><span className="hidden lg:inline">Partilhar</span>
              </button>
              {!gate && (
                <button
                  type="button"
                  className="btn btn-ghost min-h-10 border-on-navy/30 px-3 text-on-navy"
                  aria-label="Terminar sessão"
                  title="Terminar sessão"
                  onClick={() => {
                    void signOut("/login").catch(() => toast.error("Não foi possível terminar a sessão."));
                  }}
                >
                  <LogOut size={16} />
                </button>
              )}
            </div>
          </div>
          <nav aria-label="Navegação principal" className="mt-3 flex gap-2 overflow-x-auto border-t border-on-navy/15 pt-3 pb-1">
            {items.map((item) => {
              const active = item.to === "/" ? pathname === "/" : pathname.startsWith(item.to);
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex min-h-10 shrink-0 items-center gap-2 rounded-xl border px-3 text-sm font-semibold ${active ? "border-baby bg-baby text-navy shadow-sm" : "border-on-navy/20 text-on-navy hover:bg-on-navy/10"}`}
                >
                  <Icon size={17} />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>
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
      <div className="card max-w-lg p-6 sm:p-8">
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
