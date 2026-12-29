import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { formatDate, money } from "./format";
import { reconciliationBalanceStatus } from "./reconciliation-balance";
import type { Expense, ImportedReconRow, ImportedReportRow, Reconciliation, ReportSummary } from "./types";

function parseDateCell(raw: unknown): string | null {
  if (raw == null || raw === "") return null;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  if (typeof raw === "number" && raw > 25000 && raw < 80000) {
    const epoch = new Date(Date.UTC(1899, 11, 30));
    epoch.setUTCDate(epoch.getUTCDate() + Math.floor(raw));
    return epoch.toISOString().slice(0, 10);
  }
  const text = String(raw).trim();
  const isoMatch = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  const ptMatch = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (ptMatch) {
    const d = ptMatch[1].padStart(2, "0");
    const m = ptMatch[2].padStart(2, "0");
    return `${ptMatch[3]}-${m}-${d}`;
  }
  return null;
}

function parseNumberCell(raw: unknown): number | null {
  if (raw == null || raw === "") return null;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  const cleaned = String(raw)
    .replace(/kz|aoa|€/gi, "")
    .replace(/\s+/g, "")
    .trim();
  if (!cleaned || cleaned === "—" || cleaned === "-") return null;
  const normalized =
    cleaned.includes(",") && cleaned.includes(".")
      ? cleaned.replace(/\./g, "").replace(",", ".")
      : cleaned.replace(",", ".");
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

function normalizeHeader(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function pick(record: Record<string, unknown>, aliases: string[]): unknown {
  const entries = Object.entries(record);
  for (const alias of aliases) {
    const target = normalizeHeader(alias);
    const match = entries.find(([key]) => normalizeHeader(key) === target);
    if (match && match[1] != null && String(match[1]).trim() !== "") return match[1];
  }
  for (const alias of aliases) {
    const target = normalizeHeader(alias);
    const match = entries.find(([key]) => normalizeHeader(key).includes(target));
    if (match && match[1] != null && String(match[1]).trim() !== "") return match[1];
  }
  return undefined;
}

export function exportReportsExcel(rows: ReportSummary[], fileName = "relatorios.xlsx") {
  const data = rows.map((row) => ({
    Data: row.businessDate,
    Agente: row.agentName,
    "N.º de conta": row.accountNumber,
    Posto: row.agentPost,
    Estado: row.status === "enviado" ? "Enviado" : "Rascunho",
    Movimentos: row.movements,
    "Rendimento (Kz)": Number(row.earnings.toFixed(2)),
    "BAI (Kz)": Number(row.bai.toFixed(2)),
    "AB (Kz)": Number(row.ab.toFixed(2)),
    "Misto (Kz)": Number(row.misto.toFixed(2)),
    "Valor físico (Kz)": row.physicalValue == null ? "" : Number(row.physicalValue.toFixed(2)),
    Fotos: row.photoCount,
    Receptor: row.recipientEmail,
  }));
  const sheet = XLSX.utils.json_to_sheet(data);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Relatórios");
  XLSX.writeFile(book, fileName);
}

export function exportReportsPdf(rows: ReportSummary[], title = "Relatórios — Agente BAI") {
  const doc = new jsPDF({ orientation: "landscape" });
  doc.setFontSize(16);
  doc.setTextColor(12, 45, 116);
  doc.text(title, 14, 16);
  doc.setFontSize(10);
  doc.setTextColor(92, 110, 134);
  doc.text(`Exportado em ${new Date().toLocaleString("pt-AO")} · ${rows.length} registo(s)`, 14, 22);

  const totalMov = rows.reduce((s, r) => s + r.movements, 0);
  const totalEarn = rows.reduce((s, r) => s + r.earnings, 0);

  autoTable(doc, {
    startY: 28,
    head: [
      ["Data", "Agente", "N.º de conta", "Posto", "Estado", "Mov.", "Rendimento", "Valor físico", "Fotos", "Receptor"],
    ],
    body: rows.map((row) => [
      formatDate(row.businessDate),
      row.agentName,
      row.accountNumber || "—",
      row.agentPost || "—",
      row.status === "enviado" ? "Enviado" : "Rascunho",
      String(row.movements),
      money(row.earnings),
      row.physicalValue == null ? "—" : money(row.physicalValue),
      String(row.photoCount),
      row.recipientEmail || "—",
    ]),
    foot: [["Total", "", "", "", "", String(totalMov), money(totalEarn), "", "", ""]],
    styles: { fontSize: 8 },
    headStyles: { fillColor: [12, 45, 116] },
    footStyles: { fillColor: [231, 244, 251], textColor: [12, 45, 116], fontStyle: "bold" },
  });
  doc.save("relatorios.pdf");
}

export function exportReconciliationsExcel(rows: Reconciliation[], fileName = "reconciliacoes.xlsx") {
  const data = rows.map((row) => ({
    Data: row.businessDate,
    Agente: row.agentName,
    "N.º de conta": row.accountNumber,
    Posto: row.agentPost,
    "Saldo inicial (Kz)": Number(row.valorInicial.toFixed(2)),
    "Valor em mão (Kz)": Number(row.valorEmMao.toFixed(2)),
    "Valor em conta (Kz)": Number(row.valorEmConta.toFixed(2)),
    "Saída justificada (Kz)": Number(row.saidaJustificada.toFixed(2)),
    "Justificação da saída": row.justificacaoSaida,
    "Valor final (Kz)": Number(row.valorFinal.toFixed(2)),
    "Diferença (Kz)": Number(row.difference.toFixed(2)),
    Estado:
      reconciliationBalanceStatus(row.difference) === "balanced"
        ? "Equilibrado"
        : reconciliationBalanceStatus(row.difference) === "positive"
          ? "Saldo positivo"
          : "Saldo negativo",
    Nota: row.note,
  }));
  const sheet = XLSX.utils.json_to_sheet(data);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Reconciliações");
  XLSX.writeFile(book, fileName);
}

export function exportReconciliationsPdf(
  rows: Reconciliation[],
  title = "Reconciliações — Agente BAI",
) {
  const doc = new jsPDF({ orientation: "landscape" });
  doc.setFontSize(16);
  doc.setTextColor(12, 45, 116);
  doc.text(title, 14, 16);
  doc.setFontSize(10);
  doc.setTextColor(92, 110, 134);
  doc.text(`Exportado em ${new Date().toLocaleString("pt-AO")} · ${rows.length} registo(s)`, 14, 22);

  const tInicial = rows.reduce((s, r) => s + r.valorInicial, 0);
  const tMao = rows.reduce((s, r) => s + r.valorEmMao, 0);
  const tConta = rows.reduce((s, r) => s + r.valorEmConta, 0);
  const tSaida = rows.reduce((s, r) => s + r.saidaJustificada, 0);
  const tFinal = rows.reduce((s, r) => s + r.valorFinal, 0);

  autoTable(doc, {
    startY: 28,
    head: [
      ["Data", "Agente", "N.º de conta", "Posto", "Inicial", "Em mão", "Em conta", "Saída just.", "Final", "Diferença", "Estado"],
    ],
    body: rows.map((row) => [
      formatDate(row.businessDate),
      row.agentName,
      row.accountNumber || "—",
      row.agentPost || "—",
      money(row.valorInicial),
      money(row.valorEmMao),
      money(row.valorEmConta),
      money(row.saidaJustificada),
      money(row.valorFinal),
      money(row.difference),
      reconciliationBalanceStatus(row.difference) === "balanced"
        ? "Equilibrado"
        : reconciliationBalanceStatus(row.difference) === "positive"
          ? "Saldo positivo"
          : "Saldo negativo",
    ]),
    foot: [
      [
        "Totais",
        "",
        "",
        "",
        money(tInicial),
        money(tMao),
        money(tConta),
        money(tSaida),
        money(tFinal),
        "",
        "",
      ],
    ],
    styles: { fontSize: 7.5 },
    headStyles: { fillColor: [12, 45, 116] },
    footStyles: { fillColor: [231, 244, 251], textColor: [12, 45, 116], fontStyle: "bold" },
    didParseCell(hook) {
      if (hook.section === "body" && hook.column.index === 10) {
        const text = String(hook.cell.raw ?? "");
        if (text === "Saldo negativo") {
          hook.cell.styles.textColor = [185, 28, 28];
          hook.cell.styles.fontStyle = "bold";
        }
      }
    },
  });
  doc.save("reconciliacoes.pdf");
}

export function exportExpensesExcel(rows: Expense[], fileName = "despesas.xlsx") {
  const data = rows.map((row) => ({
    Data: row.businessDate,
    "Quem fez": row.agentName,
    "N.º de conta": row.accountNumber,
    Posto: row.agentPost,
    "Descrição da despesa": row.description,
    "Valor (Kz)": Number(row.amount.toFixed(2)),
    Observação: row.note,
  }));
  const sheet = XLSX.utils.json_to_sheet(data);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Despesas");
  XLSX.writeFile(book, fileName);
}

export function exportExpensesPdf(rows: Expense[], title = "Despesas — Agente BAI") {
  const doc = new jsPDF({ orientation: "landscape" });
  doc.setFontSize(16);
  doc.setTextColor(12, 45, 116);
  doc.text(title, 14, 16);
  doc.setFontSize(10);
  doc.setTextColor(92, 110, 134);
  doc.text(`Exportado em ${new Date().toLocaleString("pt-AO")} · ${rows.length} registo(s)`, 14, 22);

  const totalAmount = rows.reduce((s, r) => s + r.amount, 0);

  autoTable(doc, {
    startY: 28,
    head: [["Data", "Quem fez", "N.º de conta", "Posto", "Descrição da despesa", "Valor", "Observação"]],
    body: rows.map((row) => [
      formatDate(row.businessDate),
      row.agentName,
      row.accountNumber || "—",
      row.agentPost || "—",
      row.description,
      money(row.amount),
      row.note || "—",
    ]),
    foot: [["Totais", "", "", "", "", money(totalAmount), ""]],
    styles: { fontSize: 8.5 },
    headStyles: { fillColor: [12, 45, 116] },
    footStyles: { fillColor: [231, 244, 251], textColor: [12, 45, 116], fontStyle: "bold" },
  });
  doc.save("despesas.pdf");
}


export function mapMatrixToReportRows(matrix: unknown[][]): ImportedReportRow[] {
  if (matrix.length < 2) return [];
  const headers = matrix[0].map((cell) => String(cell ?? "").trim());
  const records = matrix.slice(1).map((row) => {
    const rec: Record<string, unknown> = {};
    headers.forEach((h, i) => {
      if (h) rec[h] = row[i];
    });
    return rec;
  });
  return mapRecordsToReportRows(records);
}

export function mapRecordsToReportRows(records: Record<string, unknown>[]): ImportedReportRow[] {
  const result: ImportedReportRow[] = [];
  for (const rec of records) {
    const date = parseDateCell(pick(rec, ["data", "date", "businessDate", "datadeservico"]));
    if (!date) continue;
    const statusRaw = String(pick(rec, ["estado", "status"]) ?? "").toLowerCase();
    const qty = parseNumberCell(pick(rec, ["movimentos", "mov", "quantidade", "quantity", "qtd"]));
    const earnings = parseNumberCell(pick(rec, ["rendimento", "valor", "earnings", "total"]));
    const physical = parseNumberCell(pick(rec, ["valorfisico", "fisico", "physical", "physicalValue"]));
    const agent = pick(rec, ["agente", "utilizador", "agent", "user", "email"]);
    const recipient = pick(rec, ["receptor", "emailreceptor", "recipient", "recipientEmail"]);
    const note = pick(rec, ["nota", "observacao", "note"]);
    const movement = pick(rec, ["movimento", "operacao", "movement"]);
    result.push({
      businessDate: date,
      agentIdentifier: agent != null ? String(agent).trim() : undefined,
      status: statusRaw.includes("enviado") ? "enviado" : "rascunho",
      recipientEmail: recipient != null ? String(recipient).trim() : undefined,
      physicalValue: physical != null && physical >= 0 ? physical : null,
      note: note != null ? String(note).trim() : undefined,
      movementName: movement != null ? String(movement).trim() : undefined,
      quantity: qty != null && qty >= 0 ? Math.floor(qty) : undefined,
      earnings: earnings != null && earnings >= 0 ? earnings : undefined,
    });
  }
  return result;
}

export function mapMatrixToReconRows(matrix: unknown[][]): ImportedReconRow[] {
  if (matrix.length < 2) return [];
  const headers = matrix[0].map((cell) => String(cell ?? "").trim());
  const records = matrix.slice(1).map((row) => {
    const rec: Record<string, unknown> = {};
    headers.forEach((h, i) => {
      if (h) rec[h] = row[i];
    });
    return rec;
  });
  return mapRecordsToReconRows(records);
}

export function mapRecordsToReconRows(records: Record<string, unknown>[]): ImportedReconRow[] {
  const result: ImportedReconRow[] = [];
  for (const rec of records) {
    const date = parseDateCell(pick(rec, ["data", "date", "businessDate"]));
    if (!date) continue;
    const inicial = parseNumberCell(
      pick(rec, ["saldoinicial", "inicial", "valorinicial", "initial"]),
    );
    const mao = parseNumberCell(pick(rec, ["valoremmao", "emmao", "mao", "cash"]));
    const conta = parseNumberCell(pick(rec, ["valoremconta", "emconta", "conta", "bank"]));
    const saida = parseNumberCell(
      pick(rec, ["saidajustificada", "saida", "justificada", "exit"]),
    );
    if (inicial == null && mao == null && conta == null) continue;
    const agent = pick(rec, ["agente", "utilizador", "agent", "user", "email"]);
    const justification = pick(rec, ["justificacaodasaida", "justificacao", "justification"]);
    const note = pick(rec, ["nota", "observacao", "note"]);
    result.push({
      businessDate: date,
      agentIdentifier: agent != null ? String(agent).trim() : undefined,
      valorInicial: Math.max(0, inicial ?? 0),
      valorEmMao: Math.max(0, mao ?? 0),
      valorEmConta: Math.max(0, conta ?? 0),
      saidaJustificada: Math.max(0, saida ?? 0),
      justificacaoSaida: justification != null ? String(justification).trim() : undefined,
      note: note != null ? String(note).trim() : undefined,
    });
  }
  return result;
}

async function extractTextFromPdfBuffer(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const raw = new TextDecoder("latin1").decode(bytes);
  const chunks: string[] = [];

  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(raw)) !== null) {
    const start = match.index + match[0].indexOf(match[1]);
    const end = start + match[1].length;
    const slice = bytes.slice(start, end);
    let content = match[1];
    if (typeof DecompressionStream !== "undefined") {
      try {
        const ds = new DecompressionStream("deflate");
        const stream = new Blob([slice]).stream().pipeThrough(ds);
        content = await new Response(stream).text();
      } catch {
        // Not deflate-compressed; inspect raw text content.
      }
    }
    const textMatches = content.match(/\(([^()]*)\)\s*Tj|\[([^\]]*)\]\s*TJ/g);
    if (textMatches) {
      for (const token of textMatches) {
        const inner = token
          .replace(/\]\s*TJ$|\)\s*Tj$/i, "")
          .replace(/^\(|^\[/i, "")
          .replace(/\)\s*-?\d*\s*\(/g, "")
          .replace(/\\n/g, "\n")
          .replace(/\\([()\\])/g, "$1")
          .replace(/[()]/g, " ")
          .replace(/\s+/g, " ")
          .trim();
        if (inner) chunks.push(inner);
      }
    }
  }
  return chunks.join("\n");
}

function parsePdfLinesToReports(text: string): ImportedReportRow[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows: ImportedReportRow[] = [];
  for (const line of lines) {
    const dateMatch = line.match(/(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})/);
    if (!dateMatch) continue;
    const date = parseDateCell(dateMatch[1]);
    if (!date) continue;
    const amounts = [...line.matchAll(/\d{1,3}(?:[.\s]\d{3})*(?:,\d{2})|\d+(?:\.\d{2})/g)]
      .map((m) => parseNumberCell(m[0]))
      .filter((v): v is number => v != null && v >= 0);
    const emailMatch = line.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    const status = /enviado/i.test(line) ? "enviado" : "rascunho";
    rows.push({
      businessDate: date,
      status,
      recipientEmail: emailMatch?.[0],
      earnings: amounts[0] ?? 0,
      physicalValue: amounts[1] ?? null,
      note: "Importado de PDF",
    });
  }
  return rows;
}

function parsePdfLinesToRecons(text: string): ImportedReconRow[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows: ImportedReconRow[] = [];
  for (const line of lines) {
    const dateMatch = line.match(/(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})/);
    if (!dateMatch) continue;
    const date = parseDateCell(dateMatch[1]);
    if (!date) continue;
    const amounts = [...line.matchAll(/\d{1,3}(?:[.\s]\d{3})*(?:,\d{2})|\d+(?:\.\d{2})/g)]
      .map((m) => parseNumberCell(m[0]))
      .filter((v): v is number => v != null && v >= 0);
    if (amounts.length < 2) continue;
    rows.push({
      businessDate: date,
      valorInicial: amounts[0] ?? 0,
      valorEmMao: amounts[1] ?? 0,
      valorEmConta: amounts[2] ?? 0,
      saidaJustificada: amounts[3] ?? 0,
      note: "Importado de PDF",
    });
  }
  return rows;
}

export async function parseReportsFile(file: File): Promise<ImportedReportRow[]> {
  const name = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();
  if (name.endsWith(".pdf")) {
    const text = await extractTextFromPdfBuffer(buffer);
    return parsePdfLinesToReports(text);
  }
  const book = XLSX.read(buffer, { type: "array", cellDates: true });
  const sheetName = book.SheetNames[0];
  if (!sheetName) return [];
  const records = XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets[sheetName], {
    defval: "",
  });
  return mapRecordsToReportRows(records);
}

export async function parseReconciliationsFile(file: File): Promise<ImportedReconRow[]> {
  const name = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();
  if (name.endsWith(".pdf")) {
    const text = await extractTextFromPdfBuffer(buffer);
    return parsePdfLinesToRecons(text);
  }
  const book = XLSX.read(buffer, { type: "array", cellDates: true });
  const sheetName = book.SheetNames[0];
  if (!sheetName) return [];
  const records = XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets[sheetName], {
    defval: "",
  });
  return mapRecordsToReconRows(records);
}
