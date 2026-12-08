import { useEffect } from "react";
import { signOut } from "@/lib/auth/client";
import { LAST_ACTIVE_KEY, markSessionActive, rememberLockEmail, sessionIsIdle } from "@/lib/agente/idle";

declare global {
  interface Window {
    __agenteEndSession?: (reason?: string) => void;
  }
}

export function IdleSession({ email, enabled }: { email: string; enabled: boolean }) {
  useEffect(() => {
    if (!enabled) return;
    let ended = false;
    let lastWrite = 0;

    const end = () => {
      if (ended) return;
      ended = true;
      rememberLockEmail(email);
      void signOut("/login?motivo=inactivo").catch(() => {
        // The cookie is still live when the server rejects or times out.
        // Never show a false logged-out screen.
        ended = false;
      });
    };

    window.__agenteEndSession = () => end();

    if (sessionIsIdle()) {
      end();
      return () => {
        delete window.__agenteEndSession;
      };
    }

    const stamp = (force = false) => {
      const now = Date.now();
      if (!force && now - lastWrite < 10_000) return;
      lastWrite = now;
      markSessionActive(now);
    };
    stamp(true);

    const onActivity = () => {
      if (sessionIsIdle()) end();
      else stamp();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible" && sessionIsIdle()) end();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === LAST_ACTIVE_KEY && sessionIsIdle()) end();
    };

    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    for (const event of events) window.addEventListener(event, onActivity, { passive: true });
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("storage", onStorage);
    const timer = window.setInterval(() => {
      if (sessionIsIdle()) end();
    }, 15_000);

    return () => {
      delete window.__agenteEndSession;
      for (const event of events) window.removeEventListener(event, onActivity);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("storage", onStorage);
      window.clearInterval(timer);
    };
  }, [email, enabled]);

  return null;
}
