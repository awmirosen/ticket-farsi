"use client";

import { useActionState } from "react";

import {
  changeUserRoleAction,
  setUserActiveAction,
  updateUserIdentityAction,
} from "@/actions/admin-users";
import { Button } from "@/components/ui/button";
import type { Role } from "@/generated/prisma/enums";
import type { Dictionary } from "@/i18n/config";
import type { AdminActionState } from "@/lib/validation/admin-users";

const inputClass =
  "mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted";

const initialState: AdminActionState = { status: "idle" };

const roles = ["USER", "SUPPORT_AGENT", "ADMIN"] as const;

function fieldErrorCodes(state: AdminActionState, field: string) {
  const codes = state.status === "error" ? state.fieldErrors?.[field] : undefined;
  return codes && codes.length > 0 ? codes : null;
}

function fieldError(
  state: AdminActionState,
  dictionary: Dictionary["admin"],
  field: string,
  id: string,
) {
  const codes = fieldErrorCodes(state, field);

  if (!codes) {
    return null;
  }

  return (
    <p id={id} className="mt-1 text-sm text-danger">
      {codes
        .map(
          (code) =>
            dictionary.fieldErrors[code as keyof typeof dictionary.fieldErrors] ??
            dictionary.fieldErrors.invalid,
        )
        .join(" ")}
    </p>
  );
}

function formError(state: AdminActionState, dictionary: Dictionary["admin"]) {
  if (state.status !== "error") {
    return null;
  }

  // Field-level messages are more useful than a generic "invalid input" alert.
  if (state.fieldErrors && Object.keys(state.fieldErrors).length > 0) {
    return null;
  }

  return (
    <p role="alert" className="text-sm text-danger">
      {dictionary.errors[state.code]}
    </p>
  );
}

function formSuccess(state: AdminActionState, dictionary: Dictionary["admin"]) {
  if (state.status !== "success") {
    return null;
  }

  return (
    <p role="status" className="text-sm text-success">
      {dictionary.detail.saved}
    </p>
  );
}

type IdentityFormProps = {
  userId: string;
  name: string;
  email: string;
  phone: string | null;
  dictionary: Dictionary["admin"];
};

export function UserIdentityForm({ userId, name, email, phone, dictionary }: IdentityFormProps) {
  const [state, formAction, pending] = useActionState(
    updateUserIdentityAction.bind(null, userId),
    initialState,
  );
  const nameError = fieldErrorCodes(state, "name");
  const emailError = fieldErrorCodes(state, "email");
  const phoneError = fieldErrorCodes(state, "phone");
  const phoneDescribedBy = phoneError
    ? "admin-user-phone-hint admin-user-phone-error"
    : "admin-user-phone-hint";

  return (
    <form action={formAction} className="space-y-4">
      <div>
        <label htmlFor="admin-user-name" className="text-sm font-medium">
          {dictionary.detail.name}
        </label>
        <input
          id="admin-user-name"
          name="name"
          type="text"
          required
          maxLength={100}
          defaultValue={name}
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? "admin-user-name-error" : undefined}
          className={inputClass}
        />
        {fieldError(state, dictionary, "name", "admin-user-name-error")}
      </div>

      <div>
        <label htmlFor="admin-user-email" className="text-sm font-medium">
          {dictionary.detail.email}
        </label>
        <input
          id="admin-user-email"
          name="email"
          type="email"
          dir="ltr"
          required
          maxLength={254}
          defaultValue={email}
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? "admin-user-email-error" : undefined}
          className={inputClass}
        />
        {fieldError(state, dictionary, "email", "admin-user-email-error")}
      </div>

      <div>
        <label htmlFor="admin-user-phone" className="text-sm font-medium">
          {dictionary.detail.phone}
        </label>
        <input
          id="admin-user-phone"
          name="phone"
          type="tel"
          dir="ltr"
          maxLength={16}
          defaultValue={phone ?? ""}
          aria-invalid={phoneError ? true : undefined}
          aria-describedby={phoneDescribedBy}
          className={inputClass}
        />
        <p id="admin-user-phone-hint" className="mt-1 text-xs text-muted">
          {dictionary.detail.phoneHint}
        </p>
        {fieldError(state, dictionary, "phone", "admin-user-phone-error")}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="md" disabled={pending}>
          {dictionary.detail.save}
        </Button>
        {formSuccess(state, dictionary)}
      </div>
      {formError(state, dictionary)}
    </form>
  );
}

type RoleFormProps = {
  userId: string;
  currentRole: Role;
  disabled: boolean;
  disabledNote?: string;
  dictionary: Dictionary["admin"];
};

export function UserRoleForm({
  userId,
  currentRole,
  disabled,
  disabledNote,
  dictionary,
}: RoleFormProps) {
  const [state, formAction, pending] = useActionState(
    changeUserRoleAction.bind(null, userId),
    initialState,
  );
  const roleError = fieldErrorCodes(state, "role");

  return (
    <form action={formAction} className="space-y-4">
      <div>
        <label htmlFor="admin-user-role" className="text-sm font-medium">
          {dictionary.detail.role}
        </label>
        <select
          id="admin-user-role"
          name="role"
          defaultValue={currentRole}
          disabled={disabled}
          aria-invalid={roleError ? true : undefined}
          aria-describedby={roleError ? "admin-user-role-error" : undefined}
          className={inputClass}
        >
          {roles.map((role) => (
            <option key={role} value={role}>
              {dictionary.roles[role]}
            </option>
          ))}
        </select>
        {fieldError(state, dictionary, "role", "admin-user-role-error")}
      </div>

      {disabledNote ? <p className="text-sm text-muted">{disabledNote}</p> : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="md" disabled={disabled || pending}>
          {dictionary.detail.changeRole}
        </Button>
        {formSuccess(state, dictionary)}
      </div>
      {formError(state, dictionary)}
    </form>
  );
}

type StatusFormProps = {
  userId: string;
  isActive: boolean;
  disabled: boolean;
  disabledNote?: string;
  dictionary: Dictionary["admin"];
};

export function UserStatusForm({
  userId,
  isActive,
  disabled,
  disabledNote,
  dictionary,
}: StatusFormProps) {
  const [state, formAction, pending] = useActionState(
    setUserActiveAction.bind(null, userId),
    initialState,
  );
  const mode = isActive ? "deactivate" : "activate";

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="mode" value={mode} />

      <p className="text-sm">
        {dictionary.detail.status}:{" "}
        <span className={isActive ? "text-success" : "text-muted"}>
          {isActive ? dictionary.status.active : dictionary.status.inactive}
        </span>
      </p>

      {disabledNote ? <p className="text-sm text-muted">{disabledNote}</p> : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          size="md"
          variant={isActive ? "danger" : "primary"}
          disabled={disabled || pending}
        >
          {isActive ? dictionary.detail.deactivate : dictionary.detail.activate}
        </Button>
        {formSuccess(state, dictionary)}
      </div>
      {formError(state, dictionary)}
    </form>
  );
}
