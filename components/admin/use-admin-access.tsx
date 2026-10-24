"use client";
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { isAdminAccessError } from "@/lib/admin/messages";
import { queryKeys } from "@/lib/queries/keys";

export function useAdminAccess(accountId: string, ...errors: unknown[]) {
  const client = useQueryClient();
  const blocked = errors.some(isAdminAccessError);
  useEffect(() => {
    if (!blocked) return;
    void client.cancelQueries({ queryKey: queryKeys.private.admin(accountId) });
    client.removeQueries({ queryKey: queryKeys.private.admin(accountId) });
    // Full navigation discards private admin UI/router state after role or account
    // changes. The destination rechecks current identity and database membership.
    window.location.replace("/auth/login?next=%2Fadmin");
  }, [accountId, blocked, client]);
  return !blocked;
}
export function AdminAccessChanged() {
  return <p role="alert" className="text-body leading-7 text-destructive">Administrator access changed. Rechecking your account…</p>;
}
