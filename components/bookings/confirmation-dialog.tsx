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
    // Pending disables every action; retain a focus target until the result arrives.
    if (open && pending) dialog.focus();
  }, [open, pending]);
  return <dialog ref={ref} aria-labelledby={id} aria-busy={pending}
    onCancel={(event) => { event.preventDefault(); if (!pending) onDismiss(); }}
    onKeyDown={(event) => {
      if (event.key !== "Tab") return;
      // Native modal dialogs make the page inert, but Chromium can move focus to
      // browser chrome at a boundary. Keep the task's Tab cycle inside the modal.
      const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
        "button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex='-1'])",
      )).filter((control) => control.getClientRects().length > 0);
      const first = controls[0], last = controls.at(-1);
      if (!first) { event.preventDefault(); event.currentTarget.focus(); }
      else if (event.shiftKey && (document.activeElement === first || document.activeElement === event.currentTarget)) {
        event.preventDefault(); last?.focus();
      } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === event.currentTarget)) {
        event.preventDefault(); first.focus();
      }
    }}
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
