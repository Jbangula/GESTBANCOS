import { useRef, type InputHTMLAttributes } from "react";
import { formatNumericInput } from "@/lib/agente/format";

type NumericInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & {
  value: string;
  onValueChange: (value: string) => void;
  allowDecimals?: boolean;
};

export function NumericInput({
  value,
  onValueChange,
  allowDecimals = true,
  inputMode,
  ...props
}: NumericInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <input
      {...props}
      ref={inputRef}
      type="text"
      inputMode={inputMode ?? (allowDecimals ? "decimal" : "numeric")}
      value={value}
      onChange={(event) => {
        const input = event.currentTarget;
        const caret = input.selectionStart ?? input.value.length;
        const tokensBeforeCaret = (input.value.slice(0, caret).match(/[\d,-]/g) ?? []).length;
        const formatted = formatNumericInput(input.value, allowDecimals);
        onValueChange(formatted);
        requestAnimationFrame(() => {
          const element = inputRef.current;
          if (!element) return;
          let tokenCount = 0;
          let nextCaret = formatted.length;
          for (let index = 0; index < formatted.length; index += 1) {
            if (/[\d,-]/.test(formatted[index])) tokenCount += 1;
            if (tokenCount >= tokensBeforeCaret) {
              nextCaret = index + 1;
              break;
            }
          }
          element.setSelectionRange(nextCaret, nextCaret);
        });
      }}
    />
  );
}
