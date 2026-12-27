import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Bell, CheckCheck, FileText } from "lucide-react";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/agente/api";
import { formatWhen } from "@/lib/agente/format";

export function NotificationsBell({ enabled = true }: { enabled?: boolean }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);

  const query = useQuery({
    queryKey: ["notifications"],
    queryFn: () => listNotifications(),
    enabled,
    refetchInterval: enabled ? 15_000 : false,
  });

  const items = query.data ?? [];
  const unread = items.filter((item) => !item.readAt).length;

  const markOne = useMutation({
    mutationFn: (id: string) => markNotificationRead({ data: id }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const markAll = useMutation({
    mutationFn: () => markAllNotificationsRead(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  return (
    <div className="relative">
      <button
        type="button"
        className="btn btn-ghost relative min-h-10 border-on-navy/30 px-3 text-on-navy"
        aria-label={`Notificações${unread > 0 ? ` (${unread} não lidas)` : ""}`}
        title="Notificações"
        onClick={() => setOpen((value) => !value)}
      >
        <Bell size={16} />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="card fixed right-3 top-16 z-50 w-[min(92vw,24rem)] p-4 text-ink shadow-xl sm:absolute sm:right-0 sm:top-12">
            <div className="flex items-center justify-between gap-2 border-b border-line pb-2">
              <p className="font-semibold">Notificações</p>
              {unread > 0 && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-baby-deep hover:underline"
                  disabled={markAll.isPending}
                  onClick={() => markAll.mutate()}
                >
                  <CheckCheck size={14} />
                  Marcar todas
                </button>
              )}
            </div>
            <div className="mt-2 max-h-80 overflow-y-auto">
              {items.length === 0 ? (
                <p className="hint py-4 text-center">Sem notificações.</p>
              ) : (
                <ul className="grid gap-2">
                  {items.map((item) => {
                    const isAlert = item.kind === "saldo_negativo";
                    return (
                      <li
                        key={item.id}
                        className={`rounded-xl border p-3 text-sm ${
                          item.readAt
                            ? "border-line bg-surface"
                            : isAlert
                              ? "border-red-300 bg-red-50/70"
                              : "border-baby-deep bg-chip/45"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p
                            className={`flex items-center gap-1.5 font-semibold ${
                              isAlert ? "text-red-800" : "text-ink"
                            }`}
                          >
                            {isAlert ? <AlertTriangle size={14} /> : <FileText size={14} className="text-baby-deep" />}
                            {item.title}
                          </p>
                          {!item.readAt && (
                            <button
                              type="button"
                              className="shrink-0 text-xs font-semibold text-baby-deep hover:underline"
                              onClick={() => markOne.mutate(item.id)}
                            >
                              Lida
                            </button>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-ink/85">{item.message}</p>
                        <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted">
                          <span>{formatWhen(item.createdAt)}</span>
                          {isAlert ? (
                            <Link
                              to="/reconciliacao"
                              className="font-semibold text-baby-deep hover:underline"
                              onClick={() => setOpen(false)}
                            >
                              Ver reconciliação
                            </Link>
                          ) : item.relatedReportId ? (
                            <Link
                              to="/relatorios/$reportId"
                              params={{ reportId: item.relatedReportId }}
                              className="font-semibold text-baby-deep hover:underline"
                              onClick={() => setOpen(false)}
                            >
                              Ver relatório
                            </Link>
                          ) : (
                            <Link
                              to="/relatorios"
                              className="font-semibold text-baby-deep hover:underline"
                              onClick={() => setOpen(false)}
                            >
                              Ver relatórios
                            </Link>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
