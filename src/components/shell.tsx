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
    <div className="min-h-screen lg:flex">
      <IdleSession email={profile.email} enabled={!gate} />
      <aside className="ledger relative hidden w-64 shrink-0 lg:flex lg:min-h-screen lg:flex-col lg:justify-between lg:p-5">
        <SidebarBody
          profile={profile}
          items={items}
          pathname={pathname}
          gate={gate}
          onNavigate={() => undefined}
        />
      </aside>
      <div className="min-w-0 flex-1">
        <header className="no-print sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line bg-surface/95 px-4 py-3 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2">
            <Logo />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{profile.companyName}</p>
              <p className="text-xs text-muted">{roleLabel(profile.role)}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ThemeQuickToggle />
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
            <button
              type="button"
              className="btn btn-ghost px-3"
              onClick={() => setOpen(true)}
              aria-label="Abrir menu"
            >
              <Menu size={18} />
            </button>
          </div>
        </header>
        {open && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <button
              type="button"
              className="absolute inset-0 bg-navy/40"
              aria-label="Fechar menu"
              onClick={() => setOpen(false)}
            />
            <div className="ledger absolute inset-y-0 left-0 flex w-80 max-w-full flex-col p-5">
              <button
                type="button"
                className="btn btn-ghost mb-4 self-end border-on-navy/30 text-on-navy"
                onClick={() => setOpen(false)}
              >
                <X size={18} /> Fechar
              </button>
              <SidebarBody
                profile={profile}
                items={items}
                pathname={pathname}
                gate={gate}
                onNavigate={() => setOpen(false)}
              />
            </div>
          </div>
        )}
        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function SidebarBody({
  profile,
  items,
  pathname,
  gate,
  onNavigate,
}: {
  profile: MeOk;
  items: typeof NAV;
  pathname: string;
  gate: boolean;
  onNavigate: () => void;
}) {
  return (
    <>
      <div>
        <div className="flex items-center gap-3">
          <Logo />
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-[0.16em] text-baby">AGENTE</p>
            <p className="truncate text-base font-semibold text-on-navy">{profile.companyName}</p>
          </div>
        </div>
        <nav className="mt-8 grid gap-1">
          {items.map((item) => {
            const active = item.to === "/" ? pathname === "/" : pathname.startsWith(item.to);
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={onNavigate}
                className={`flex min-h-11 items-center gap-3 rounded-2xl px-3 text-sm font-semibold ${active ? "bg-baby text-navy" : "text-on-navy hover:bg-on-navy/10"}`}
              >
                <Icon size={18} />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
      <div className="mt-8 grid gap-3">
        <ThemeQuickToggle tone="ledger" />
        <Link
          to="/android"
          onClick={onNavigate}
          className="text-center text-sm font-semibold text-baby"
        >
          Aplicação Android
        </Link>
        <button
          type="button"
          className="btn btn-baby w-full"
          onClick={() => shareLink(profile.companyName)}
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
    </>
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
