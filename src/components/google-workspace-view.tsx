import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, FileSpreadsheet, FileText, LogOut, MessageSquare, Presentation, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { GoogleSignInButton } from "@/components/google-sign-in-button";
import {
  importReconciliations,
  importReports,
  listReconciliations,
  listReports,
} from "@/lib/agente/api";
import { formatDate, money, monthStartISO, todayISO } from "@/lib/agente/format";
import { errorText, useMe } from "@/lib/agente/hooks";
import { mapMatrixToReconRows, mapMatrixToReportRows } from "@/lib/agente/io";
import {
  CHAT_CONSOLE_URL,
  createSummaryGoogleDoc,
  createSummaryGoogleSlides,
  exportReconsToGoogleSheet,
  exportReportsToGoogleSheet,
  getSpreadsheetTabs,
  googleWorkspaceSignIn,
  googleWorkspaceSignOut,
  initGoogleWorkspaceAuth,
  listGoogleChatSpaces,
  listGoogleSpreadsheets,
  readSheetValues,
  sendGoogleChatMessage,
  type ChatSpace,
  type DriveFileSummary,
} from "@/lib/google/workspace";

type TabId = "sheets" | "docs" | "slides" | "chat";

type PendingConfirm = {
  title: string;
  description: string;
  confirmLabel: string;
  run: () => Promise<void>;
};

export function GoogleWorkspaceView() {
  const me = useMe();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<TabId>("sheets");
  const [from, setFrom] = useState(monthStartISO());
  const [to, setTo] = useState(todayISO());

  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [spreadsheets, setSpreadsheets] = useState<DriveFileSummary[]>([]);
  const [selectedSheetId, setSelectedSheetId] = useState("");
  const [sheetTabs, setSheetTabs] = useState<string[]>([]);
  const [selectedTabName, setSelectedTabName] = useState("");
  const [importTarget, setImportTarget] = useState<"reports" | "reconciliations">("reports");
  const [loadingSheets, setLoadingSheets] = useState(false);

  const [spaces, setSpaces] = useState<ChatSpace[]>([]);
  const [selectedSpace, setSelectedSpace] = useState("");
  const [chatText, setChatText] = useState("");
  const [chatError, setChatError] = useState<string | null>(null);
  const [loadingChat, setLoadingChat] = useState(false);

  const [lastCreatedUrl, setLastCreatedUrl] = useState<{ label: string; url: string } | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const canManageWorkspace =
    me.data?.ok === true && (me.data.role === "admin" || me.data.role === "supervisor");

  const reportsQuery = useQuery({
    queryKey: ["workspace-reports", from, to],
    queryFn: () => listReports({ data: { from, to, userId: "all", drafts: true } }),
    enabled: canManageWorkspace,
  });
  const reconsQuery = useQuery({
    queryKey: ["workspace-recons", from, to],
    queryFn: () => listReconciliations({ data: { from, to, userId: "all" } }),
    enabled: canManageWorkspace,
  });

  const reports = reportsQuery.data ?? [];
  const reconciliations = reconsQuery.data ?? [];
  const companyName = me.data?.ok ? me.data.companyName : "Agente BAI";

  useEffect(() => {
    if (!canManageWorkspace) {
      setIsCheckingAuth(false);
      return;
    }
    const unsubscribe = initGoogleWorkspaceAuth(
      (signedInUser, accessToken) => {
        setGoogleUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setGoogleUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      },
    );
    return unsubscribe;
  }, [canManageWorkspace]);

  const handleAuthError = (err: unknown) => {
    const status = (err as { status?: number })?.status;
    if (status === 401) {
      setToken(null);
      setNeedsAuth(true);
      setAuthNotice("A sessão Google expirou. Ligue novamente para continuar.");
    }
  };

  const handleConnect = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleWorkspaceSignIn();
      setGoogleUser(result.user);
      setToken(result.accessToken);
      setNeedsAuth(false);
      toast.success("Conta Google ligada.");
    } catch (error) {
      setAuthNotice("Autorização cancelada ou bloqueada. Permita pop-ups e tente novamente.");
      toast.error(errorText(error));
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleDisconnect = async () => {
    await googleWorkspaceSignOut();
    setSpreadsheets([]);
    setSheetTabs([]);
    setSpaces([]);
    setLastCreatedUrl(null);
    toast.success("Conta Google desligada.");
  };

  const loadSpreadsheets = async () => {
    if (!token) return;
    setLoadingSheets(true);
    try {
      const list = await listGoogleSpreadsheets(token);
      setSpreadsheets(list);
      if (list[0]) {
        setSelectedSheetId(list[0].id);
        const tabs = await getSpreadsheetTabs(token, list[0].id);
        setSheetTabs(tabs);
        setSelectedTabName(tabs[0] ?? "");
      } else {
        setSelectedSheetId("");
        setSheetTabs([]);
        setSelectedTabName("");
      }
    } catch (error) {
      handleAuthError(error);
      toast.error(errorText(error));
    } finally {
      setLoadingSheets(false);
    }
  };

  const loadTabsForSpreadsheet = async (spreadsheetId: string) => {
    setSelectedSheetId(spreadsheetId);
    setSheetTabs([]);
    setSelectedTabName("");
    if (!token || !spreadsheetId) return;
    try {
      const tabs = await getSpreadsheetTabs(token, spreadsheetId);
      setSheetTabs(tabs);
      setSelectedTabName(tabs[0] ?? "");
    } catch (error) {
      handleAuthError(error);
      toast.error(errorText(error));
    }
  };

  const loadSpaces = async () => {
    if (!token) return;
    setLoadingChat(true);
    setChatError(null);
    try {
      const list = await listGoogleChatSpaces(token);
      setSpaces(list);
      setSelectedSpace(list[0]?.name ?? "");
    } catch (error) {
      handleAuthError(error);
      const message = error instanceof Error ? error.message : "Erro ao carregar espaços.";
      setChatError(message);
    } finally {
      setLoadingChat(false);
    }
  };

  const importReportsMut = useMutation({
    mutationFn: importReports,
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ["reports"] });
      await queryClient.invalidateQueries({ queryKey: ["workspace-reports"] });
      toast.success(`${res.created} relatório(s) importado(s) do Google Sheets.`);
    },
    onError: (err) => toast.error(errorText(err)),
  });

  const importReconsMut = useMutation({
    mutationFn: importReconciliations,
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ["recon"] });
      await queryClient.invalidateQueries({ queryKey: ["workspace-recons"] });
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
      toast.success(
        res.negativeCount > 0
          ? `${res.imported} reconciliação(ões) importada(s). ${res.negativeCount} alerta(s) de saldo negativo enviado(s).`
          : `${res.imported} reconciliação(ões) importada(s) do Google Sheets.`,
      );
    },
    onError: (err) => toast.error(errorText(err)),
  });

  const executeConfirm = async () => {
    if (!pendingConfirm) return;
    setActionBusy(true);
    try {
      await pendingConfirm.run();
      setPendingConfirm(null);
    } catch (error) {
      handleAuthError(error);
      toast.error(errorText(error));
    } finally {
      setActionBusy(false);
    }
  };

  const prefillNegativeAlert = () => {
    const negatives = reconciliations.filter((r) => r.difference < 0);
    if (negatives.length === 0) {
      setChatText(
        `Resumo ${companyName} (${formatDate(from)} – ${formatDate(to)}): ${reports.length} relatório(s), rendimento ${money(reports.reduce((s, r) => s + r.earnings, 0))}. Sem saldos negativos.`,
      );
      return;
    }
    const details = negatives
      .slice(0, 10)
      .map((r) => `• ${formatDate(r.businessDate)} — ${r.agentName}: ${money(r.difference)}`)
      .join("\n");
    setChatText(
      `⚠️ Alerta de saldo negativo — ${companyName}\nPeríodo: ${formatDate(from)} a ${formatDate(to)}\n${details}`,
    );
  };

  if (me.isPending || isCheckingAuth) {
    return (
      <div className="card p-6">
        <p className="hint">A verificar ligação com Google Workspace…</p>
      </div>
    );
  }

  if (!canManageWorkspace) {
    return (
      <section className="card grid gap-2 p-6">
        <p className="text-sm font-semibold tracking-[0.14em] text-baby-deep">GOOGLE WORKSPACE</p>
        <h1 className="text-2xl sm:text-3xl">Acesso restrito</h1>
        <p className="hint">
          A importação, exportação, retirada de documentos e o Google Workspace estão disponíveis apenas para administradores e supervisores.
        </p>
      </section>
    );
  }

  return (
    <div className="grid gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold tracking-[0.14em] text-baby-deep">GOOGLE WORKSPACE</p>
          <h1 className="text-3xl sm:text-4xl">Sheets, Docs, Slides e Chat</h1>
          <p className="hint mt-1">
            Exporte e importe relatórios e reconciliações, gere documentos e apresentações ou envie alertas para espaços de equipa.
          </p>
        </div>
        {!needsAuth && googleUser && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="badge">{googleUser.email || googleUser.displayName || "Google ligado"}</span>
            <button type="button" className="btn btn-ghost min-h-10" onClick={() => void handleDisconnect()}>
              <LogOut size={16} />
              Desligar
            </button>
          </div>
        )}
      </header>

      {needsAuth ? (
        <section className="card grid gap-4 p-6 sm:p-8">
          <h2 className="text-2xl">Ligar conta Google</h2>
          <p className="hint max-w-2xl">
            Ao ligar a sua conta Google com a sua permissão, esta aplicação pode ler e criar folhas de cálculo no Google Sheets, gerar relatórios no Google Docs, criar apresentações no Google Slides e enviar alertas para espaços do Google Chat.
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-line bg-canvas p-4">
              <FileSpreadsheet className="text-baby-deep" size={20} />
              <p className="mt-2 font-semibold">Google Sheets</p>
              <p className="hint mt-1">Exportar e importar tabelas de relatórios e reconciliações.</p>
            </div>
            <div className="rounded-2xl border border-line bg-canvas p-4">
              <FileText className="text-baby-deep" size={20} />
              <p className="mt-2 font-semibold">Google Docs</p>
              <p className="hint mt-1">Gerar documentos de resumo do período.</p>
            </div>
            <div className="rounded-2xl border border-line bg-canvas p-4">
              <Presentation className="text-baby-deep" size={20} />
              <p className="mt-2 font-semibold">Google Slides</p>
              <p className="hint mt-1">Criar apresentações executivas dos resultados.</p>
            </div>
            <div className="rounded-2xl border border-line bg-canvas p-4">
              <MessageSquare className="text-baby-deep" size={20} />
              <p className="mt-2 font-semibold">Google Chat</p>
              <p className="hint mt-1">Partilhar alertas de saldo negativo com a equipa.</p>
            </div>
          </div>
          {authNotice && <p className="text-sm font-semibold text-red-700">{authNotice}</p>}
          <div className="pt-2">
            <GoogleSignInButton
              onClick={() => void handleConnect()}
              disabled={isLoggingIn}
              label={isLoggingIn ? "A ligar…" : "Entrar com Google"}
            />
          </div>
        </section>
      ) : (
        <>
          <section className="card grid gap-3 p-4 sm:grid-cols-3">
            <label>
              <span className="label">De</span>
              <input className="field" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label>
              <span className="label">Até</span>
              <input className="field" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
            <div className="flex flex-col justify-end">
              <p className="hint">
                Período carregado: <strong>{reports.length}</strong> relatório(s) ·{" "}
                <strong>{reconciliations.length}</strong> reconciliação(ões)
              </p>
            </div>
          </section>

          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: "sheets", label: "Google Sheets", icon: FileSpreadsheet },
                { id: "docs", label: "Google Docs", icon: FileText },
                { id: "slides", label: "Google Slides", icon: Presentation },
                { id: "chat", label: "Google Chat", icon: MessageSquare },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={tab === item.id ? "btn btn-primary" : "btn btn-ghost"}
                  onClick={() => setTab(item.id)}
                >
                  <Icon size={16} />
                  {item.label}
                </button>
              );
            })}
          </div>

          {lastCreatedUrl && (
            <div className="card flex flex-wrap items-center justify-between gap-3 border-baby bg-baby/25 p-4">
              <p className="font-semibold">{lastCreatedUrl.label}</p>
              <a
                href={lastCreatedUrl.url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-baby min-h-10"
              >
                Abrir no Google
                <ExternalLink size={16} />
              </a>
            </div>
          )}

          {tab === "sheets" && (
            <section className="grid gap-4 lg:grid-cols-2">
              <article className="card grid gap-3 p-5">
                <h2 className="text-xl">Exportar para Google Sheets</h2>
                <p className="hint">
                  Cria uma nova folha de cálculo na sua conta Google Drive com os registos do período seleccionado.
                </p>
                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!token || reports.length === 0}
                    onClick={() =>
                      setPendingConfirm({
                        title: "Criar folha de cálculo de Relatórios?",
                        description: `Será criado um novo ficheiro no Google Sheets com ${reports.length} relatório(s) de ${formatDate(from)} a ${formatDate(to)}.`,
                        confirmLabel: "Criar folha",
                        run: async () => {
                          if (!token) return;
                          const created = await exportReportsToGoogleSheet(
                            token,
                            `Relatórios ${companyName} (${from} a ${to})`,
                            reports,
                          );
                          setLastCreatedUrl({ label: "Folha de Relatórios criada com sucesso.", url: created.url });
                          toast.success("Relatórios exportados para Google Sheets.");
                        },
                      })
                    }
                  >
                    Exportar relatórios ({reports.length})
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={!token || reconciliations.length === 0}
                    onClick={() =>
                      setPendingConfirm({
                        title: "Criar folha de cálculo de Reconciliações?",
                        description: `Será criado um novo ficheiro no Google Sheets com ${reconciliations.length} reconciliação(ões) de ${formatDate(from)} a ${formatDate(to)}.`,
                        confirmLabel: "Criar folha",
                        run: async () => {
                          if (!token) return;
                          const created = await exportReconsToGoogleSheet(
                            token,
                            `Reconciliações ${companyName} (${from} a ${to})`,
                            reconciliations,
                          );
                          setLastCreatedUrl({
                            label: "Folha de Reconciliações criada com sucesso.",
                            url: created.url,
                          });
                          toast.success("Reconciliações exportadas para Google Sheets.");
                        },
                      })
                    }
                  >
                    Exportar reconciliações ({reconciliations.length})
                  </button>
                </div>
              </article>

              <article className="card grid gap-3 p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xl">Importar de Google Sheets</h2>
                  <button
                    type="button"
                    className="btn btn-ghost min-h-9 px-3"
                    disabled={loadingSheets}
                    onClick={() => void loadSpreadsheets()}
                  >
                    <RefreshCw size={15} />
                    Listar
                  </button>
                </div>
                <p className="hint">
                  Escolha uma folha de cálculo existente no seu Google Drive e o separador real a importar.
                </p>
                {spreadsheets.length === 0 ? (
                  <p className="hint">Clique em «Listar» para carregar as suas folhas de cálculo.</p>
                ) : (
                  <div className="grid gap-3">
                    <label>
                      <span className="label">Folha de cálculo</span>
                      <select
                        className="select"
                        value={selectedSheetId}
                        onChange={(e) => void loadTabsForSpreadsheet(e.target.value)}
                      >
                        {spreadsheets.map((file) => (
                          <option key={file.id} value={file.id}>
                            {file.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span className="label">Separador</span>
                      <select
                        className="select"
                        value={selectedTabName}
                        onChange={(e) => setSelectedTabName(e.target.value)}
                      >
                        {sheetTabs.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span className="label">Destino</span>
                      <select
                        className="select"
                        value={importTarget}
                        onChange={(e) =>
                          setImportTarget(e.target.value as "reports" | "reconciliations")
                        }
                      >
                        <option value="reports">Relatórios</option>
                        <option value="reconciliations">Reconciliações</option>
                      </select>
                    </label>
                    <button
                      type="button"
                      className="btn btn-primary w-fit"
                      disabled={!selectedSheetId || !selectedTabName}
                      onClick={() =>
                        setPendingConfirm({
                          title: `Importar ${importTarget === "reports" ? "relatórios" : "reconciliações"} do Google Sheets?`,
                          description: `Serão lidas as linhas do separador «${selectedTabName}» e guardadas na base de dados desta empresa.`,
                          confirmLabel: "Importar dados",
                          run: async () => {
                            if (!token) return;
                            const matrix = await readSheetValues(token, selectedSheetId, selectedTabName);
                            if (importTarget === "reports") {
                              const parsed = mapMatrixToReportRows(matrix);
                              if (!parsed.length) throw new Error("Nenhuma linha de relatório válida encontrada.");
                              await importReportsMut.mutateAsync({ data: parsed });
                            } else {
                              const parsed = mapMatrixToReconRows(matrix);
                              if (!parsed.length) throw new Error("Nenhuma reconciliação válida encontrada.");
                              await importReconsMut.mutateAsync({ data: parsed });
                            }
                          },
                        })
                      }
                    >
                      Importar separador seleccionado
                    </button>
                  </div>
                )}
              </article>
            </section>
          )}

          {tab === "docs" && (
            <section className="card grid gap-4 p-5">
              <h2 className="text-xl">Gerar relatório em Google Docs</h2>
              <p className="hint">
                Cria um documento formatado no Google Docs com o resumo executivo, {reports.length} relatório(s) e {reconciliations.length} reconciliação(ões) do período seleccionado.
              </p>
              <button
                type="button"
                className="btn btn-primary w-fit"
                disabled={!token}
                onClick={() =>
                  setPendingConfirm({
                    title: "Criar documento no Google Docs?",
                    description: `Será criado um novo Google Doc com o resumo de ${companyName} (${formatDate(from)} – ${formatDate(to)}).`,
                    confirmLabel: "Criar documento",
                    run: async () => {
                      if (!token) return;
                      const created = await createSummaryGoogleDoc(token, {
                        title: `Relatório Executivo — ${companyName} (${from} a ${to})`,
                        companyName,
                        periodLabel: `${formatDate(from)} a ${formatDate(to)}`,
                        reports,
                        reconciliations,
                      });
                      setLastCreatedUrl({ label: "Documento criado no Google Docs.", url: created.url });
                      toast.success("Documento gerado no Google Docs.");
                    },
                  })
                }
              >
                <FileText size={16} />
                Gerar Google Doc
              </button>
            </section>
          )}

          {tab === "slides" && (
            <section className="card grid gap-4 p-5">
              <h2 className="text-xl">Gerar apresentação em Google Slides</h2>
              <p className="hint">
                Cria uma apresentação no Google Slides com indicadores principais, totais de rendimento e destaques de reconciliação.
              </p>
              <button
                type="button"
                className="btn btn-primary w-fit"
                disabled={!token}
                onClick={() =>
                  setPendingConfirm({
                    title: "Criar apresentação no Google Slides?",
                    description: `Será criada uma nova apresentação para ${companyName} com os dados de ${formatDate(from)} a ${formatDate(to)}.`,
                    confirmLabel: "Criar apresentação",
                    run: async () => {
                      if (!token) return;
                      const created = await createSummaryGoogleSlides(token, {
                        title: `Apresentação — ${companyName} (${from} a ${to})`,
                        companyName,
                        periodLabel: `${formatDate(from)} a ${formatDate(to)}`,
                        reports,
                        reconciliations,
                      });
                      setLastCreatedUrl({ label: "Apresentação criada no Google Slides.", url: created.url });
                      toast.success("Apresentação gerada no Google Slides.");
                    },
                  })
                }
              >
                <Presentation size={16} />
                Gerar Google Slides
              </button>
            </section>
          )}

          {tab === "chat" && (
            <section className="card grid gap-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xl">Enviar alertas no Google Chat</h2>
                  <p className="hint">
                    Requer conta Google Workspace (Business/Enterprise) e app Google Chat configurada na consola Google Cloud.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost min-h-9 px-3"
                  disabled={loadingChat}
                  onClick={() => void loadSpaces()}
                >
                  <RefreshCw size={15} />
                  Carregar espaços
                </button>
              </div>

              {chatError && (
                <div className="rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
                  <p className="font-semibold">Não foi possível aceder ao Google Chat.</p>
                  <p className="mt-1">{chatError}</p>
                  <a
                    href={CHAT_CONSOLE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1 font-semibold underline"
                  >
                    Configurar Google Chat API na consola
                    <ExternalLink size={14} />
                  </a>
                </div>
              )}

              <label>
                <span className="label">Espaço</span>
                <select
                  className="select"
                  value={selectedSpace}
                  onChange={(e) => setSelectedSpace(e.target.value)}
                  disabled={spaces.length === 0}
                >
                  {spaces.length === 0 ? (
                    <option value="">Sem espaços carregados</option>
                  ) : (
                    spaces.map((space) => (
                      <option key={space.name} value={space.name}>
                        {space.displayName || space.name}
                      </option>
                    ))
                  )}
                </select>
              </label>

              <label>
                <span className="label">Mensagem</span>
                <textarea
                  className="field min-h-28"
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="Escreva um resumo ou clique abaixo para preencher com os alertas de saldo negativo."
                />
              </label>

              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-ghost" onClick={prefillNegativeAlert}>
                  Preencher alerta de saldo negativo
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!selectedSpace || !chatText.trim()}
                  onClick={() =>
                    setPendingConfirm({
                      title: "Enviar mensagem para o Google Chat?",
                      description: `A mensagem será publicada no espaço seleccionado (${spaces.find((s) => s.name === selectedSpace)?.displayName || selectedSpace}).`,
                      confirmLabel: "Enviar mensagem",
                      run: async () => {
                        if (!token) return;
                        await sendGoogleChatMessage(token, selectedSpace, chatText.trim());
                        toast.success("Mensagem enviada para o Google Chat.");
                      },
                    })
                  }
                >
                  <MessageSquare size={16} />
                  Enviar no Chat
                </button>
              </div>
            </section>
          )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title ?? ""}
        description={pendingConfirm?.description ?? ""}
        confirmLabel={pendingConfirm?.confirmLabel ?? "Confirmar"}
        busy={actionBusy}
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => void executeConfirm()}
      />
    </div>
  );
}
