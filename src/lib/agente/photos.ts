import type { ReportPhotoInput } from "./types";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_DIMENSION = 1600;
const MAX_BYTES = 1.8 * 1024 * 1024;

export async function compressPhotoFile(file: File): Promise<ReportPhotoInput> {
  const rawType = file.type.toLowerCase();
  if (!ALLOWED_TYPES.has(rawType)) {
    throw new Error("Formato inválido. Escolha uma imagem JPG, PNG ou WebP.");
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Não foi possível processar a imagem."));
    el.src = dataUrl;
  });

  const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height, 1));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas indisponível para comprimir a imagem.");
  ctx.drawImage(img, 0, 0, width, height);

  const outputType: "image/jpeg" | "image/webp" =
    rawType === "image/webp" ? "image/webp" : "image/jpeg";
  let resultUrl = canvas.toDataURL(outputType, 0.82);

  if (estimateBytes(resultUrl) > MAX_BYTES) {
    resultUrl = canvas.toDataURL("image/jpeg", 0.65);
  }
  if (estimateBytes(resultUrl) > 2 * 1024 * 1024) {
    throw new Error("A imagem é demasiado grande mesmo após compressão (máx. 2 MB).");
  }

  const finalMime: "image/jpeg" | "image/webp" = resultUrl.startsWith("data:image/webp;")
    ? "image/webp"
    : "image/jpeg";

  return {
    fileName: file.name || "foto.jpg",
    mimeType: finalMime,
    dataUrl: resultUrl,
  };
}

function estimateBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(",");
  if (comma === -1) return 0;
  return Math.floor(((dataUrl.length - comma - 1) * 3) / 4);
}
