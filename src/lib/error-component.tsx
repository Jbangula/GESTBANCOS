import { Link, type ErrorComponentProps } from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";

const FALLBACK_MESSAGE = "Ocorreu um erro inesperado. Tente recarregar a página.";

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return FALLBACK_MESSAGE;
}

export function AppErrorComponent({ error }: ErrorComponentProps) {
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <div className="card grid max-w-md justify-items-center gap-3 p-6 text-center">
        <span className="text-red-600" aria-hidden="true">
          <TriangleAlert className="size-10" strokeWidth={2} />
        </span>
        <h1 className="text-2xl font-semibold">Ocorreu um erro</h1>
        <p className="hint break-words">{errorMessage(error)}</p>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => window.location.reload()}
          >
            Recarregar página
          </button>
          <Link to="/" className="btn btn-ghost">
            Voltar ao painel
          </Link>
        </div>
      </div>
    </main>
  );
}

export function AppNotFoundComponent() {
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <div className="card grid max-w-md justify-items-center gap-3 p-6 text-center">
        <p className="text-sm font-semibold tracking-[0.14em] text-baby-deep">404</p>
        <h1 className="text-2xl font-semibold">Página não encontrada</h1>
        <p className="hint">O endereço que tentou abrir não existe ou foi movido.</p>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <Link to="/" className="btn btn-primary">
            Voltar ao painel
          </Link>
          <Link to="/login" className="btn btn-ghost">
            Ir para entrada
          </Link>
        </div>
      </div>
    </main>
  );
}
