"use client";

import { useCallback, useState, type FormEvent } from "react";
import { Alert, Badge, Button, Card, Empty, Field, Input, Loading, Select } from "@/components/ui";
import { apiFetch, errorMessage } from "@/lib/ui/api";
import { useApiQuery } from "@/lib/ui/use-query";
import { formatDateTime, titleCase } from "@/lib/ui/format";
import type { MemberView } from "@/lib/ui/types";

const ROLE_RANK: Record<string, number> = { owner: 4, admin: 3, editor: 2, viewer: 1 };

export function MembersTab({
  projectId,
  canManage,
  currentUserId,
  currentUserRole,
}: {
  projectId: string;
  canManage: boolean;
  currentUserId: string;
  currentUserRole: string;
}) {
  const loader = useCallback(
    () => apiFetch<MemberView[]>(`/api/projects/${projectId}/members`).then((r) => r.data),
    [projectId],
  );
  const { data: membersData, loading, error: loadError, reload } = useApiQuery(loader);
  const members = membersData ?? [];
  const actorRank = ROLE_RANK[currentUserRole] ?? 0;
  // Assignable roles are strictly below the actor's own role; the owner role
  // is never assignable (mirrors lib/auth/membership-rules.ts).
  const assignableRoles = ["viewer", "editor", "admin"].filter((r) => ROLE_RANK[r]! < actorRank);
  const [error, setError] = useState<string | null>(null);
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState("viewer");
  const [busy, setBusy] = useState(false);

  async function handleAdd(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/projects/${projectId}/members`, {
        method: "POST",
        body: { userId: userId.trim(), role },
      });
      setUserId("");
      reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function changeRole(targetUserId: string, nextRole: string) {
    setError(null);
    try {
      await apiFetch(`/api/projects/${projectId}/members/${targetUserId}`, {
        method: "PATCH",
        body: { role: nextRole },
      });
      reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function remove(targetUserId: string) {
    setError(null);
    try {
      await apiFetch(`/api/projects/${projectId}/members/${targetUserId}`, { method: "DELETE" });
      reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="space-y-4">
      {error || loadError ? <Alert tone="error">{error ?? loadError}</Alert> : null}

      {canManage ? (
        <Card title="Add a member" subtitle="Owner/admin only. Roles: admin > editor > viewer (owner is fixed at project creation).">
          <form onSubmit={(e) => void handleAdd(e)} className="grid gap-2 sm:grid-cols-3">
            <Field label="User id (uuid)" htmlFor="member-user-id" hint="Ask the person for their profile/user id.">
              <Input id="member-user-id" required value={userId} onChange={(e) => setUserId(e.target.value)} placeholder="uuid" />
            </Field>
            <Field label="Role" htmlFor="member-role">
              <Select id="member-role" value={role} onChange={(e) => setRole(e.target.value)}>
                {(assignableRoles.length > 0 ? assignableRoles : ["viewer"]).map((r) => (
                  <option key={r} value={r}>
                    {titleCase(r)}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="flex items-end">
              <Button type="submit" size="sm" disabled={busy || userId.trim().length === 0}>
                Add member
              </Button>
            </div>
          </form>
        </Card>
      ) : (
        <Alert tone="info">Only the project owner and admins can manage membership.</Alert>
      )}

      <Card title="Members">
        {loading ? <Loading /> : null}
        {!loading && members.length === 0 ? <Empty>No members.</Empty> : null}
        <ul className="space-y-2">
          {members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-neutral-200 p-3 dark:border-neutral-800">
              <div>
                <span className="text-sm font-medium">{m.profile?.displayName ?? "Member"}</span>{" "}
                <Badge tone={m.role === "owner" ? "info" : "neutral"}>{titleCase(m.role)}</Badge>
                {m.userId === currentUserId ? <span className="ml-1 text-xs text-neutral-500">(you)</span> : null}
                <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                  User {m.userId.slice(0, 8)}… · since {formatDateTime(m.createdAt)}
                </p>
              </div>
              {canManage && m.role !== "owner" && m.userId !== currentUserId && (ROLE_RANK[m.role] ?? 0) < actorRank ? (
                <div className="flex items-center gap-2">
                  <Select
                    aria-label={`Role for ${m.profile?.displayName ?? m.userId}`}
                    value={m.role}
                    onChange={(e) => void changeRole(m.userId, e.target.value)}
                    className="w-32"
                  >
                    {assignableRoles.map((r) => (
                      <option key={r} value={r}>
                        {titleCase(r)}
                      </option>
                    ))}
                  </Select>
                  <Button size="sm" variant="ghost" onClick={() => void remove(m.userId)}>
                    Remove
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
