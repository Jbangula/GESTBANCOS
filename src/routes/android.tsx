import { createFileRoute, Link } from "@tanstack/react-router";
import { AndroidInstall } from "@/components/android-install";
import { Logo } from "@/components/logo";
import { ThemeQuickToggle } from "@/components/theme";

export const Route = createFileRoute("/android")({ component: AndroidPage });

function AndroidPage() {
  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <section className="ledger flex flex-col justify-between gap-10 p-8 sm:p-12">
        <Logo variant="lockup" className="w-52" />
        <div className="max-w-md">
          <p className="text-xs font-semibold tracking-[0.18em] text-baby">ANDROID</p>
          <h1 className="mt-3 text-4xl text-on-navy sm:text-5xl">A mesma consola, no telemóvel.</h1>
          <p className="mt-4 text-on-navy/80">
            Movimentos, rendimento e fecho do dia com o logótipo do agente autorizado. O APK é uma janela segura para este site.
          </p>
        </div>
        <Link to="/login" className="text-sm font-semibold text-baby">
          Voltar à entrada
        </Link>
      </section>
      <section className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2 className="text-3xl">Instalar no Android</h2>
            <ThemeQuickToggle />
          </div>
          <div className="mt-6">
            <AndroidInstall />
          </div>
        </div>
      </section>
    </main>
  );
}
