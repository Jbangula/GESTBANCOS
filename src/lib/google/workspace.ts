import { getApp, getApps, initializeApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from "firebase/auth";
import firebaseConfig from "../../../firebase-applet-config.json";
import { formatDate, money } from "../agente/format";
import { reconciliationBalanceStatus } from "../agente/reconciliation-balance";
import type { Reconciliation, ReportSummary } from "../agente/types";

export const WORKSPACE_PROJECT_ID = firebaseConfig.projectId;
export const CHAT_CONSOLE_URL = `https://console.cloud.google.com/apis/api/chat.googleapis.com/hangouts-chat?project=${WORKSPACE_PROJECT_ID}`;

export const SCOPES = [
  "https://www.googleapis.com/auth/drive",
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/drive.readonly",
  "https://www.googleapis.com/auth/spreadsheets",
  "https://www.googleapis.com/auth/spreadsheets.readonly",
  "https://www.googleapis.com/auth/documents",
  "https://www.googleapis.com/auth/documents.readonly",
  "https://www.googleapis.com/auth/presentations",
  "https://www.googleapis.com/auth/presentations.readonly",
  "https://www.googleapis.com/auth/chat.spaces",
  "https://www.googleapis.com/auth/chat.spaces.create",
  "https://www.googleapis.com/auth/chat.spaces.readonly",
  "https://www.googleapis.com/auth/chat.messages",
  "https://www.googleapis.com/auth/chat.messages.create",
  "https://www.googleapis.com/auth/chat.messages.readonly",
  "https://www.googleapis.com/auth/chat.memberships",
  "https://www.googleapis.com/auth/chat.memberships.readonly",
  "https://www.googleapis.com/auth/chat.messages.reactions",
  "https://www.googleapis.com/auth/chat.messages.reactions.create",
  "https://www.googleapis.com/auth/chat.messages.reactions.readonly",
  "https://www.googleapis.com/auth/chat.delete",
  "https://www.googleapis.com/auth/chat.users.readstate",
  "https://www.googleapis.com/auth/chat.users.readstate.readonly",
  "https://www.googleapis.com/auth/chat.users.sections",
  "https://www.googleapis.com/auth/chat.users.sections.readonly",
  "https://www.googleapis.com/auth/chat.users.spacesettings",
  "https://www.googleapis.com/auth/chat.customemojis",
  "https://www.googleapis.com/auth/chat.customemojis.readonly",
] as const;

const firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}

let isSigningIn = false;
// In-memory cache ONLY — never persisted to localStorage or sessionStorage.
let cachedAccessToken: string | null = null;

export function initGoogleWorkspaceAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void,
) {
  return onAuthStateChanged(auth, (user) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

export async function googleWorkspaceSignIn(): Promise<{ user: User; accessToken: string }> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error("Não foi possível obter o token de acesso Google.");
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function googleWorkspaceSignOut(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
}

export function getGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

async function googleFetch<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  if (response.status === 401) {
    cachedAccessToken = null;
    const err = new Error("Sessão Google expirada. Volte a ligar a sua conta.");
    (err as Error & { status?: number }).status = 401;
    throw err;
  }
  const text = await response.text();
  let json: unknown = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { error: { message: text } };
  }
  if (!response.ok) {
    const message =
      (json as { error?: { message?: string } })?.error?.message ||
      `Erro Google API (${response.status}).`;
    const err = new Error(message);
    (err as Error & { status?: number }).status = response.status;
    throw err;
  }
  return json as T;
}

export type DriveFileSummary = { id: string; name: string; modifiedTime?: string };

export async function listGoogleSpreadsheets(accessToken: string): Promise<DriveFileSummary[]> {
  const q = encodeURIComponent(
    "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false",
  );
  const fields = encodeURIComponent("files(id,name,modifiedTime)");
  const data = await googleFetch<{ files?: DriveFileSummary[] }>(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&orderBy=modifiedTime desc&pageSize=30`,
    accessToken,
  );
  return data.files ?? [];
}

export async function getSpreadsheetTabs(
  accessToken: string,
  spreadsheetId: string,
): Promise<string[]> {
  const fields = encodeURIComponent("sheets.properties.title");
  const data = await googleFetch<{ sheets?: { properties?: { title?: string } }[] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=${fields}`,
    accessToken,
  );
  return (data.sheets ?? [])
    .map((sheet) => sheet.properties?.title)
    .filter((title): title is string => Boolean(title));
}

export async function readSheetValues(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
): Promise<unknown[][]> {
  const range = encodeURIComponent(`'${sheetTitle.replace(/'/g, "''")}'!A1:Z500`);
  const data = await googleFetch<{ values?: unknown[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}`,
    accessToken,
  );
  return data.values ?? [];
}

export async function exportReportsToGoogleSheet(
  accessToken: string,
  title: string,
  rows: ReportSummary[],
): Promise<{ spreadsheetId: string; url: string }> {
  const created = await googleFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    sheets?: { properties?: { title?: string; sheetId?: number } }[];
  }>("https://sheets.googleapis.com/v4/spreadsheets", accessToken, {
    method: "POST",
    body: JSON.stringify({
      properties: { title },
      sheets: [{ properties: { title: "Relatórios" } }],
    }),
  });
  const tabTitle = created.sheets?.[0]?.properties?.title ?? "Relatórios";
  const values: (string | number)[][] = [
    ["Data", "Agente", "N.º de conta", "Posto", "Estado", "Movimentos", "Rendimento (Kz)", "BAI (Kz)", "AB (Kz)", "Misto (Kz)", "Valor físico (Kz)", "Fotos", "Receptor"],
    ...rows.map((r) => [
      r.businessDate,
      r.agentName,
      r.accountNumber,
      r.agentPost,
      r.status === "enviado" ? "Enviado" : "Rascunho",
      r.movements,
      Number(r.earnings.toFixed(2)),
      Number(r.bai.toFixed(2)),
      Number(r.ab.toFixed(2)),
      Number(r.misto.toFixed(2)),
      r.physicalValue == null ? "" : Number(r.physicalValue.toFixed(2)),
      r.photoCount,
      r.recipientEmail,
    ]),
    [
      "TOTAL",
      "",
      "",
      "",
      "",
      rows.reduce((s, r) => s + r.movements, 0),
      Number(rows.reduce((s, r) => s + r.earnings, 0).toFixed(2)),
      Number(rows.reduce((s, r) => s + r.bai, 0).toFixed(2)),
      Number(rows.reduce((s, r) => s + r.ab, 0).toFixed(2)),
      Number(rows.reduce((s, r) => s + r.misto, 0).toFixed(2)),
      "",
      rows.reduce((s, r) => s + r.photoCount, 0),
      "",
    ],
  ];
  const range = encodeURIComponent(`'${tabTitle}'!A1`);
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(created.spreadsheetId)}/values/${range}?valueInputOption=USER_ENTERED`,
    accessToken,
    { method: "PUT", body: JSON.stringify({ values }) },
  );
  return {
    spreadsheetId: created.spreadsheetId,
    url:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
  };
}

export async function exportReconsToGoogleSheet(
  accessToken: string,
  title: string,
  rows: Reconciliation[],
): Promise<{ spreadsheetId: string; url: string }> {
  const created = await googleFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    sheets?: { properties?: { title?: string } }[];
  }>("https://sheets.googleapis.com/v4/spreadsheets", accessToken, {
    method: "POST",
    body: JSON.stringify({
      properties: { title },
      sheets: [{ properties: { title: "Reconciliações" } }],
    }),
  });
  const tabTitle = created.sheets?.[0]?.properties?.title ?? "Reconciliações";
  const values: (string | number)[][] = [
    ["Data", "Agente", "N.º de conta", "Posto", "Saldo inicial (Kz)", "Valor em mão (Kz)", "Valor em conta (Kz)", "Saída justificada (Kz)", "Valor final (Kz)", "Diferença (Kz)", "Estado", "Justificação", "Nota"],
    ...rows.map((r) => [
      r.businessDate,
      r.agentName,
      r.accountNumber,
      r.agentPost,
      Number(r.valorInicial.toFixed(2)),
      Number(r.valorEmMao.toFixed(2)),
      Number(r.valorEmConta.toFixed(2)),
      Number(r.saidaJustificada.toFixed(2)),
      Number(r.valorFinal.toFixed(2)),
      Number(r.difference.toFixed(2)),
      reconciliationBalanceStatus(r.difference) === "balanced"
        ? "Equilibrado"
        : reconciliationBalanceStatus(r.difference) === "positive"
          ? "Saldo positivo"
          : "Saldo negativo",
      r.justificacaoSaida,
      r.note,
    ]),
  ];
  const range = encodeURIComponent(`'${tabTitle}'!A1`);
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(created.spreadsheetId)}/values/${range}?valueInputOption=USER_ENTERED`,
    accessToken,
    { method: "PUT", body: JSON.stringify({ values }) },
  );
  return {
    spreadsheetId: created.spreadsheetId,
    url:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
  };
}

export async function createSummaryGoogleDoc(
  accessToken: string,
  input: {
    title: string;
    companyName: string;
    periodLabel: string;
    reports: ReportSummary[];
    reconciliations: Reconciliation[];
  },
): Promise<{ documentId: string; url: string }> {
  const created = await googleFetch<{ documentId: string }>(
    "https://docs.googleapis.com/v1/documents",
    accessToken,
    { method: "POST", body: JSON.stringify({ title: input.title }) },
  );
  const totalMov = input.reports.reduce((s, r) => s + r.movements, 0);
  const totalEarn = input.reports.reduce((s, r) => s + r.earnings, 0);
  const negatives = input.reconciliations.filter((r) => r.difference < 0);

  const lines = [
    `${input.title}\n`,
    `Empresa: ${input.companyName}\n`,
    `Período: ${input.periodLabel}\n`,
    `Gerado em: ${new Date().toLocaleString("pt-AO")}\n\n`,
    `Resumo Executivo\n`,
    `• Total de relatórios: ${input.reports.length}\n`,
    `• Total de movimentos: ${totalMov}\n`,
    `• Rendimento total: ${money(totalEarn)}\n`,
    `• Reconciliações no período: ${input.reconciliations.length}\n`,
    `• Alertas de saldo negativo: ${negatives.length}\n\n`,
    `Relatórios\n`,
    ...(input.reports.length === 0
      ? ["Sem relatórios neste período.\n"]
      : input.reports
          .slice(0, 100)
          .map(
            (r) => {
              const meta = [r.accountNumber ? `Conta: ${r.accountNumber}` : "", r.agentPost ? `Posto: ${r.agentPost}` : ""]
                .filter(Boolean)
                .join(" · ");
              return `• ${formatDate(r.businessDate)} | ${r.agentName}${meta ? ` (${meta})` : ""} | ${r.status === "enviado" ? "Enviado" : "Rascunho"} | ${r.movements} mov. | ${money(r.earnings)}\n`;
            },
          )),
    `\nReconciliações\n`,
    ...(input.reconciliations.length === 0
      ? ["Sem reconciliações neste período.\n"]
      : input.reconciliations
          .slice(0, 100)
          .map(
            (r) => {
              const meta = [r.accountNumber ? `Conta: ${r.accountNumber}` : "", r.agentPost ? `Posto: ${r.agentPost}` : ""]
                .filter(Boolean)
                .join(" · ");
              return `• ${formatDate(r.businessDate)} | ${r.agentName}${meta ? ` (${meta})` : ""} | Inicial: ${money(r.valorInicial)} | Final: ${money(r.valorFinal)} | Dif.: ${money(r.difference)}\n`;
            },
          )),
  ];
  const fullText = lines.join("");
  await googleFetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(created.documentId)}:batchUpdate`,
    accessToken,
    {
      method: "POST",
      body: JSON.stringify({
        requests: [
          {
            insertText: {
              location: { index: 1 },
              text: fullText,
            },
          },
          {
            updateParagraphStyle: {
              range: { startIndex: 1, endIndex: input.title.length + 2 },
              paragraphStyle: { namedStyleType: "TITLE" },
              fields: "namedStyleType",
            },
          },
        ],
      }),
    },
  );
  return {
    documentId: created.documentId,
    url: `https://docs.google.com/document/d/${created.documentId}/edit`,
  };
}

export async function createSummaryGoogleSlides(
  accessToken: string,
  input: {
    title: string;
    companyName: string;
    periodLabel: string;
    reports: ReportSummary[];
    reconciliations: Reconciliation[];
  },
): Promise<{ presentationId: string; url: string }> {
  const created = await googleFetch<{
    presentationId: string;
    slides?: { objectId: string }[];
  }>("https://slides.googleapis.com/v1/presentations", accessToken, {
    method: "POST",
    body: JSON.stringify({ title: input.title }),
  });

  const totalMov = input.reports.reduce((s, r) => s + r.movements, 0);
  const totalEarn = input.reports.reduce((s, r) => s + r.earnings, 0);
  const negatives = input.reconciliations.filter((r) => r.difference < 0);

  const slide1Id = "slide_summary_1";
  const slide2Id = "slide_recon_2";
  const titleBox1 = "title_box_1";
  const bodyBox1 = "body_box_1";
  const titleBox2 = "title_box_2";
  const bodyBox2 = "body_box_2";

  const makeBox = (objectId: string, pageObjectId: string, x: number, y: number, w: number, h: number) => ({
    createShape: {
      objectId,
      shapeType: "TEXT_BOX",
      elementProperties: {
        pageObjectId,
        size: {
          width: { magnitude: w, unit: "PT" },
          height: { magnitude: h, unit: "PT" },
        },
        transform: {
          scaleX: 1,
          scaleY: 1,
          translateX: x,
          translateY: y,
          unit: "PT",
        },
      },
    },
  });

  const requests: Record<string, unknown>[] = [
    { createSlide: { objectId: slide1Id, slideLayoutReference: { predefinedLayout: "BLANK" } } },
    makeBox(titleBox1, slide1Id, 40, 35, 640, 50),
    { insertText: { objectId: titleBox1, text: `${input.companyName} — Resumo do Período` } },
    {
      updateTextStyle: {
        objectId: titleBox1,
        style: { bold: true, fontSize: { magnitude: 24, unit: "PT" } },
        fields: "bold,fontSize",
      },
    },
    makeBox(bodyBox1, slide1Id, 40, 100, 640, 240),
    {
      insertText: {
        objectId: bodyBox1,
        text: [
          `Período: ${input.periodLabel}`,
          `Relatórios registados: ${input.reports.length}`,
          `Total de movimentos: ${totalMov}`,
          `Rendimento total: ${money(totalEarn)}`,
          `Reconciliações: ${input.reconciliations.length}`,
          `Saldos negativos: ${negatives.length}`,
        ].join("\n\n"),
      },
    },
    { createSlide: { objectId: slide2Id, slideLayoutReference: { predefinedLayout: "BLANK" } } },
    makeBox(titleBox2, slide2Id, 40, 35, 640, 50),
    { insertText: { objectId: titleBox2, text: "Destaques de Reconciliação" } },
    {
      updateTextStyle: {
        objectId: titleBox2,
        style: { bold: true, fontSize: { magnitude: 24, unit: "PT" } },
        fields: "bold,fontSize",
      },
    },
    makeBox(bodyBox2, slide2Id, 40, 100, 640, 260),
    {
      insertText: {
        objectId: bodyBox2,
        text:
          input.reconciliations.length === 0
            ? "Sem reconciliações neste período."
            : input.reconciliations
                .slice(0, 8)
                .map(
                  (r) => {
                    const meta = [r.accountNumber ? `Conta ${r.accountNumber}` : "", r.agentPost ? r.agentPost : ""]
                      .filter(Boolean)
                      .join(" · ");
                    return `${formatDate(r.businessDate)} · ${r.agentName}${meta ? ` (${meta})` : ""}: Inicial ${money(r.valorInicial)} | Final ${money(r.valorFinal)} (${money(r.difference)})`;
                  },
                )
                .join("\n"),
      },
    },
  ];

  await googleFetch(
    `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(created.presentationId)}:batchUpdate`,
    accessToken,
    { method: "POST", body: JSON.stringify({ requests }) },
  );

  return {
    presentationId: created.presentationId,
    url: `https://docs.google.com/presentation/d/${created.presentationId}/edit`,
  };
}

export type ChatSpace = {
  name: string;
  displayName?: string;
  type?: string;
  spaceType?: string;
};

export async function listGoogleChatSpaces(accessToken: string): Promise<ChatSpace[]> {
  const data = await googleFetch<{ spaces?: ChatSpace[] }>(
    "https://chat.googleapis.com/v1/spaces?pageSize=50",
    accessToken,
  );
  return data.spaces ?? [];
}

export async function sendGoogleChatMessage(
  accessToken: string,
  spaceName: string,
  text: string,
): Promise<{ name: string }> {
  return googleFetch<{ name: string }>(
    `https://chat.googleapis.com/v1/${spaceName}/messages`,
    accessToken,
    { method: "POST", body: JSON.stringify({ text }) },
  );
}
