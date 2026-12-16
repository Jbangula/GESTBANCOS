import type { Payer, Role } from "./types";

const THOUSANDS_SEPARATOR = "\u202f";

export function formatNumericInput(raw: string, allowDecimals = true): string {
  let value = raw.trim().replace(/[\s\u00a0\u202f]/g, "");
  const negative = value.startsWith("-");
  value = value.replace(/-/g, "");

  let integerPart = value;
  let decimalPart = "";
  let hasDecimal = false;
  if (allowDecimals) {
    if (value.includes(",")) {
      const parts = value.split(",");
      integerPart = parts.shift() ?? "";
      decimalPart = parts.join("").replace(/\D/g, "");
      hasDecimal = true;
    } else {
      const dots = value.match(/\./g)?.length ?? 0;
      const lastDot = value.lastIndexOf(".");
      const fractionLength = value.length - lastDot - 1;
      const dotIsDecimal = dots === 1 && (fractionLength === 0 || fractionLength <= 2);
      if (dotIsDecimal) {
        integerPart = value.slice(0, lastDot);
        decimalPart = value.slice(lastDot + 1).replace(/\D/g, "");
        hasDecimal = true;
      }
    }
  }

  integerPart = integerPart.replace(/\D/g, "");
  if (!allowDecimals) decimalPart = "";
  const groupedInteger = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, THOUSANDS_SEPARATOR);
  const sign = negative ? "-" : "";
  return `${sign}${groupedInteger}${hasDecimal ? `,${decimalPart}` : ""}`;
}

export function money(value: number): string {
  const formatted = new Intl.NumberFormat("pt-PT", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
  return `${formatted} Kz`;
}

export function formatDate(iso: string): string {
  const day = iso.slice(0, 10);
  const [y, m, d] = day.split("-");
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

export function formatWhen(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-PT", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

export function todayISO(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export function shiftISO(days: number): string {
  const now = new Date();
  now.setDate(now.getDate() + days);
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export function monthStartISO(): string {
  const now = new Date();
  const local = new Date(now.getFullYear(), now.getMonth(), 1);
  const shifted = new Date(local.getTime() - local.getTimezoneOffset() * 60000);
  return shifted.toISOString().slice(0, 10);
}

export function payerLabel(payer: Payer): string {
  if (payer === "MISTO") return "BAI / AB";
  return payer;
}

export function roleLabel(role: Role): string {
  if (role === "admin") return "Administrador";
  if (role === "supervisor") return "Supervisor";
  return "Agente";
}

export function parseMoneyInput(raw: string): number | null {
  const trimmed = raw.trim().replace(/[\s\u00a0\u202f]/g, "").replace(/kz/gi, "");
  if (!trimmed) return null;
  const normalized =
    trimmed.includes(",") && trimmed.includes(".")
      ? trimmed.replace(/\./g, "").replace(",", ".")
      : trimmed.replace(",", ".");
  const value = Number(normalized);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 100) / 100;
}

export function cents(value: number): number {
  return Math.round(value * 100);
}
