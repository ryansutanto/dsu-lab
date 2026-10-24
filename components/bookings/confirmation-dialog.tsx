"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

export function ConfirmationDialog({ open, title, children, pending, confirmLabel, destructive = false, disabled = false, onConfirm, onDismiss }: {
  open: boolean; title: string; children: ReactNode; pending: boolean; confirmLabel: string;
  destructive?: boolean; disabled?: boolean; onConfirm: () => void; onDismiss: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) { dialog.showModal(); cancelRef.current?.focus(); }
    else if (!open && dialog.open) dialog.close();
  }, [open]);
  return <dialog ref={ref} aria-labelledby={id} aria-busy={pending}
    onCancel={(event) => { event.preventDefault(); if (!pending) onDismiss(); }}
    className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl border border-border bg-card p-4 text-card-foreground shadow-xl backdrop:bg-black/60 sm:p-6">
    <div className="space-y-5">
      <h2 id={id} className="text-card-title font-bold">{title}</h2>
      {children}
      <div className="flex flex-wrap justify-end gap-3">
        <Button ref={cancelRef} variant="outline" disabled={pending} onClick={onDismiss}>Go back</Button>
        <Button variant={destructive ? "destructive" : "primary"} disabled={pending || disabled} onClick={onConfirm}>
          {pending ? "Submitting…" : confirmLabel}
        </Button>
      </div>
    </div>
  </dialog>;
}
