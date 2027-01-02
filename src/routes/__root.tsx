import { useState } from "react";
import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { Analytics } from "@vercel/analytics/react";
import { AuthProvider } from "@/lib/auth/provider";
import { PreviewHostBridge } from "@/components/preview-host-bridge";
import { THEME_BOOT, useTheme } from "@/components/theme-state";
import { AppNotFoundComponent } from "@/lib/error-component";
import appCss from "../styles.css?url";

const APP_NAME = "Agente BAI";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: APP_NAME },
      { name: "description", content: "Consola de movimentos, rendimento e reconciliação do agente bancário." },
      { name: "theme-color", content: "#0c2d74" },
    ],
    links: [
      { rel: "icon", type: "image/png", href: "/brand/agente-bai-icon.png" },
      { rel: "stylesheet", href: appCss },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Outfit:wght@500;600;700&family=Source+Sans+3:wght@400;500;600;700&display=swap",
      },
      { rel: "manifest", href: "/__grok/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/__grok/icon-180.png" },
    ],
  }),
  notFoundComponent: AppNotFoundComponent,
  component: RootComponent,
});

function RootComponent() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, refetchOnWindowFocus: true, staleTime: 4000 },
        },
      }),
  );
  return (
    <html lang="pt" className="antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        <HeadContent />
      </head>
      <body>
        <PreviewHostBridge />
        <AuthProvider>
          <QueryClientProvider client={queryClient}>
            <Outlet />
            <ThemedToaster />
          </QueryClientProvider>
        </AuthProvider>
        <Analytics />
        <Scripts />
      </body>
    </html>
  );
}

function ThemedToaster() {
  const { ready, resolved } = useTheme();
  return <Toaster position="top-center" theme={ready ? resolved : "system"} />;
}
