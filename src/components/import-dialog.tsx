import { useRef, useState } from "react";
import { FileSpreadsheet, FileText, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { money } from "@/lib/agente/format";
import { parseReconciliationsFile, parseReportsFile } from "@/lib/agente/io";
import type { ImportedReconRow, ImportedReportRow } from "@/lib/agente/types";

export function ImportDialog({
  open,
  mode,
  busy = false,
  onClose,
  onImportReports,
  onImportRecons,
}: {
  open: boolean;
  mode: "reports" | "reconciliations";
  busy?: boolean;
  onClose: () => void;
  onImportReports?: (rows: ImportedReportRow[]) => void;
  onImportRecons?: (rows: ImportedReconRow[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [reportRows, setReportRows] = useState<ImportedReportRow[]>([]);
  const [reconRows, setReconRows] = useState<ImportedReconRow[]>([]);
  const [parsing, setParsing] = useState(false);

  if (!open) return null;

  const reset = () => {
    setFileName("");
    setReportRows([]);
    setReconRows([]);
    if (inputRef.current) inputRef.current.value = "";
  };

  const close = () => {
    reset();
    onClose();
  };

  const handleFile = async (file: File | null) => {
    if (!file) return;
    setParsing(true);
    setFileName(file.name);
    try {
      if (mode === "reports") {
        const parsed = await parseReportsFile(file);
        setReportRows(parsed);
        if (parsed.length === 0) {
          toast.error("Não foram encontradas linhas válidas neste ficheiro. Confirme a coluna Data.");
        }
      } else {
        const parsed = await parseReconciliationsFile(file);
        setReconRows(parsed);
        if (parsed.length === 0) {
          toast.error(
            "Não foram encontradas reconciliações válidas neste ficheiro. Confirme Data e valores.",
          );
        }
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao ler o ficheiro.");
      reset();
    } finally {
      setParsing(false);
    }
  };

  const count = mode === "reports" ? reportRows.length : reconRows.length;

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-dialog-title"
    >
      <div className="card max-h-[85vh] w-full max-w-2xl overflow-y-auto p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="import-dialog-title" className="text-xl">
              {mode === "reports" ? "Importar relatórios" : "Importar reconciliações"}
            </h2>
            <p className="hint mt-1">
              Aceita ficheiros Excel (.xlsx, .xls), CSV (.csv) e PDF (.pdf) com texto seleccionável.
            </p>
          </div>
          <button type="button" className="btn btn-ghost min-h-10 px-2" onClick={close} aria-label="Fechar">
            <X size={18} />
          </button>
        </div>

        <div className="mt-4 rounded-2xl border border-dashed border-line bg-canvas p-5 text-center">
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xls,.csv,.pdf"
            className="sr-only"
            id="import-file-input"
            onChange={(event) => void handleFile(event.target.files?.[0] ?? null)}
          />
          <label htmlFor="import-file-input" className="inline-flex cursor-pointer flex-col items-center gap-2">
            <div className="flex gap-2 text-baby-deep">
              <FileSpreadsheet size={24} />
              <FileText size={24} />
            </div>
            <span className="font-semibold">
              {fileName ? fileName : "Escolher ficheiro Excel, CSV ou PDF"}
            </span>
            <span className="hint">
              {mode === "reports"
                ? "Colunas esperadas: Data, Agente, Estado, Movimentos, Rendimento, Valor físico, Receptor"
                : "Colunas esperadas: Data, Agente, Saldo inicial, Valor em mão, Valor em conta, Saída justificada"}
            </span>
          </label>
        </div>

        {parsing && <p className="hint mt-4">A analisar ficheiro…</p>}

        {mode === "reports" && reportRows.length > 0 && (
          <div className="table-wrap mt-4 max-h-64 overflow-y-auto rounded-xl border border-line">
            <table className="data">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Agente</th>
                  <th>Estado</th>
                  <th>Mov.</th>
                  <th>Rendimento</th>
                </tr>
              </thead>
              <tbody>
                {reportRows.slice(0, 20).map((row, idx) => (
                  <tr key={`${row.businessDate}-${idx}`}>
                    <td className="num">{row.businessDate}</td>
                    <td>{row.agentIdentifier || "Utilizador actual"}</td>
                    <td>{row.status === "enviado" ? "Enviado" : "Rascunho"}</td>
                    <td className="num">{row.quantity ?? "—"}</td>
                    <td className="num">{row.earnings != null ? money(row.earnings) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {reportRows.length > 20 && (
              <p className="hint p-2">A mostrar 20 de {reportRows.length} linhas.</p>
            )}
          </div>
        )}

        {mode === "reconciliations" && reconRows.length > 0 && (
          <div className="table-wrap mt-4 max-h-64 overflow-y-auto rounded-xl border border-line">
            <table className="data">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Agente</th>
                  <th>Inicial</th>
                  <th>Em mão</th>
                  <th>Em conta</th>
                  <th>Saída</th>
                </tr>
              </thead>
              <tbody>
                {reconRows.slice(0, 20).map((row, idx) => (
                  <tr key={`${row.businessDate}-${idx}`}>
                    <td className="num">{row.businessDate}</td>
                    <td>{row.agentIdentifier || "Utilizador actual"}</td>
                    <td className="num">{money(row.valorInicial)}</td>
                    <td className="num">{money(row.valorEmMao)}</td>
                    <td className="num">{money(row.valorEmConta)}</td>
                    <td className="num">{money(row.saidaJustificada ?? 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {reconRows.length > 20 && (
              <p className="hint p-2">A mostrar 20 de {reconRows.length} linhas.</p>
            )}
          </div>
        )}

        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || parsing || count === 0}
            onClick={() => {
              if (mode === "reports") onImportReports?.(reportRows);
              else onImportRecons?.(reconRows);
            }}
          >
            <Upload size={16} />
            {busy ? "A importar…" : `Importar ${count} linha(s)`}
          </button>
        </div>
      </div>
    </div>
  );
}
