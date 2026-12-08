export function Logo({
  variant = "mark",
  className = "",
}: {
  variant?: "mark" | "lockup";
  className?: string;
}) {
  if (variant === "lockup") {
    return (
      <img
        src="/brand/agente-bai-lockup.png"
        alt="Agente BAI, agente autorizado"
        width={436}
        height={378}
        className={`h-auto rounded-3xl bg-white object-contain ${className}`}
        draggable={false}
      />
    );
  }
  return (
    <span className={`inline-flex items-center rounded-xl bg-white px-1.5 py-1 ${className}`}>
      <img
        src="/brand/agente-bai-mark.png"
        alt="Agente BAI"
        width={226}
        height={138}
        className="h-10 w-auto object-contain"
        draggable={false}
      />
    </span>
  );
}
