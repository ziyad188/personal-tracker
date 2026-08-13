"use client";

import { AlertTriangle } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { Button } from "@/components/ui/button";

type ConfirmOptions = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
};

type ConfirmContextValue = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmContextValue | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolverRef = useRef<((confirmed: boolean) => void) | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const confirmRef = useRef<HTMLButtonElement | null>(null);

  const close = useCallback((confirmed: boolean) => {
    resolverRef.current?.(confirmed);
    resolverRef.current = null;
    setOptions(null);
  }, []);

  const confirm = useCallback<ConfirmContextValue>((nextOptions) => {
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      setOptions(nextOptions);
    });
  }, []);

  useEffect(() => {
    if (!options) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    (options.destructive ? confirmRef.current : cancelRef.current)?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        close(false);
      }
      if (event.key === "Tab") {
        const focusable = [cancelRef.current, confirmRef.current].filter(
          (el): el is HTMLButtonElement => el !== null,
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
      previouslyFocused?.focus();
    };
  }, [options, close]);

  const value = useMemo(() => confirm, [confirm]);

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      {options ? (
        <div className="fixed inset-0 z-[110] grid place-items-center bg-black/60 px-4">
          <div
            aria-labelledby="confirm-dialog-title"
            aria-modal="true"
            className="w-full max-w-sm rounded-lg border border-[#304039] bg-[#17231e] p-5 text-[#f4f8f2] shadow-panel"
            role="dialog"
          >
            <div className="flex items-start gap-3">
              <span
                className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${
                  options.destructive
                    ? "bg-[#3a171f] text-[#fda4af]"
                    : "bg-[#24362e] text-[#d9ff63]"
                }`}
              >
                <AlertTriangle className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2
                  className="text-base font-bold text-[#f7fbf5]"
                  id="confirm-dialog-title"
                >
                  {options.title}
                </h2>
                {options.description ? (
                  <p className="mt-1 text-sm text-[#9eb1a5]">
                    {options.description}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                className="h-10 rounded-lg border border-[#304039] px-4 text-sm font-bold text-[#e8f1e8] hover:bg-[#24362e]"
                onClick={() => close(false)}
                ref={cancelRef}
                type="button"
              >
                {options.cancelLabel ?? "Cancel"}
              </button>
              <Button
                className={
                  options.destructive
                    ? "bg-[#fb7185] text-[#3a171f] hover:bg-[#f75d75]"
                    : "bg-[#d9ff63] text-[#111b16] hover:bg-[#c9ef59]"
                }
                onClick={() => close(true)}
                ref={confirmRef}
                type="button"
              >
                {options.confirmLabel ?? "Confirm"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmContextValue {
  const context = useContext(ConfirmContext);
  if (!context) {
    throw new Error("useConfirm must be used within a ConfirmProvider");
  }
  return context;
}
