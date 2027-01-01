"use client";

import { useActionState } from "react";

import { updateSettingsAction } from "@/actions/settings";
import { Button } from "@/components/ui/button";
import type { Dictionary } from "@/i18n/config";
import {
  HELPDESK_SETTINGS_LIMITS,
  TICKET_DEFAULT_PRIORITIES,
  type HelpdeskSettings,
} from "@/lib/settings/defaults";
import { resolveSettingsVersion, type SettingsActionState } from "@/lib/validation/settings";

const inputClass =
  "mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted";

const initialState: SettingsActionState = { status: "idle" };

function fieldErrorCodes(state: SettingsActionState, field: string) {
  const codes = state.status === "error" ? state.fieldErrors?.[field] : undefined;
  return codes && codes.length > 0 ? codes : null;
}

function fieldError(
  state: SettingsActionState,
  dictionary: Dictionary["admin"]["settings"],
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

type SettingsFormProps = {
  initialSettings: HelpdeskSettings;
  version: number;
  canUpdate: boolean;
  dictionary: Dictionary;
};

export function SettingsForm({
  initialSettings,
  version,
  canUpdate,
  dictionary,
}: SettingsFormProps) {
  const [state, formAction, pending] = useActionState(updateSettingsAction, initialState);
  const settingsDictionary = dictionary.admin.settings;
  const disabled = pending || !canUpdate;
  const currentVersion = resolveSettingsVersion(state, version);

  const priorityError = fieldError(
    state,
    settingsDictionary,
    "ticketDefaultPriority",
    "settings-priority-error",
  );
  const maxSizeError = fieldError(
    state,
    settingsDictionary,
    "attachmentMaxFileSizeMb",
    "settings-max-size-error",
  );
  const maxPerMessageError = fieldError(
    state,
    settingsDictionary,
    "attachmentMaxPerMessage",
    "settings-max-per-message-error",
  );
  const notificationsError = fieldError(
    state,
    settingsDictionary,
    "notifications",
    "settings-notifications-error",
  );
  const versionError = fieldError(
    state,
    settingsDictionary,
    "expectedVersion",
    "settings-version-error",
  );
  const formErrorMessage =
    state.status === "error" && (!state.fieldErrors || Object.keys(state.fieldErrors).length === 0)
      ? settingsDictionary.errors[state.code]
      : null;

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="expectedVersion" value={currentVersion} />

      {!canUpdate ? (
        <p className="rounded-card border border-border bg-surface-muted p-4 text-sm text-muted">
          {settingsDictionary.readOnlyNote}
        </p>
      ) : null}

      <section className="rounded-card border border-border bg-surface p-6">
        <h2 className="text-lg font-semibold">{settingsDictionary.ticketSectionTitle}</h2>
        <p className="mt-1 text-sm text-muted">{settingsDictionary.ticketSectionDescription}</p>

        <div className="mt-5 max-w-sm">
          <label htmlFor="settings-priority" className="text-sm font-medium">
            {settingsDictionary.defaultPriorityLabel}
          </label>
          <select
            id="settings-priority"
            name="ticketDefaultPriority"
            defaultValue={initialSettings.ticketDefaultPriority}
            disabled={disabled}
            aria-invalid={priorityError ? true : undefined}
            aria-describedby={
              priorityError
                ? "settings-priority-hint settings-priority-error"
                : "settings-priority-hint"
            }
            className={inputClass}
          >
            {TICKET_DEFAULT_PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {dictionary.tickets.priorities[priority]}
              </option>
            ))}
          </select>
          <p id="settings-priority-hint" className="mt-1 text-xs text-muted">
            {settingsDictionary.defaultPriorityHint}
          </p>
          {priorityError}
        </div>
      </section>

      <section className="rounded-card border border-border bg-surface p-6">
        <h2 className="text-lg font-semibold">{settingsDictionary.attachmentSectionTitle}</h2>
        <p className="mt-1 text-sm text-muted">{settingsDictionary.attachmentSectionDescription}</p>

        <div className="mt-5 grid max-w-2xl gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="settings-max-size" className="text-sm font-medium">
              {settingsDictionary.maxFileSizeLabel}
            </label>
            <input
              id="settings-max-size"
              name="attachmentMaxFileSizeMb"
              type="number"
              inputMode="numeric"
              min={HELPDESK_SETTINGS_LIMITS.attachmentMaxFileSizeMb.min}
              max={HELPDESK_SETTINGS_LIMITS.attachmentMaxFileSizeMb.max}
              step={1}
              required
              defaultValue={initialSettings.attachmentMaxFileSizeMb}
              disabled={disabled}
              dir="ltr"
              aria-invalid={maxSizeError ? true : undefined}
              aria-describedby={
                maxSizeError
                  ? "settings-max-size-hint settings-max-size-error"
                  : "settings-max-size-hint"
              }
              className={inputClass}
            />
            <p id="settings-max-size-hint" className="mt-1 text-xs text-muted">
              {settingsDictionary.maxFileSizeHint}
            </p>
            {maxSizeError}
          </div>

          <div>
            <label htmlFor="settings-max-per-message" className="text-sm font-medium">
              {settingsDictionary.maxPerMessageLabel}
            </label>
            <input
              id="settings-max-per-message"
              name="attachmentMaxPerMessage"
              type="number"
              inputMode="numeric"
              min={HELPDESK_SETTINGS_LIMITS.attachmentMaxPerMessage.min}
              max={HELPDESK_SETTINGS_LIMITS.attachmentMaxPerMessage.max}
              step={1}
              required
              defaultValue={initialSettings.attachmentMaxPerMessage}
              disabled={disabled}
              dir="ltr"
              aria-invalid={maxPerMessageError ? true : undefined}
              aria-describedby={
                maxPerMessageError
                  ? "settings-max-per-message-hint settings-max-per-message-error"
                  : "settings-max-per-message-hint"
              }
              className={inputClass}
            />
            <p id="settings-max-per-message-hint" className="mt-1 text-xs text-muted">
              {settingsDictionary.maxPerMessageHint}
            </p>
            {maxPerMessageError}
          </div>
        </div>
      </section>

      <section className="rounded-card border border-border bg-surface p-6">
        <h2 className="text-lg font-semibold">{settingsDictionary.notificationsSectionTitle}</h2>
        <p className="mt-1 text-sm text-muted">
          {settingsDictionary.notificationsSectionDescription}
        </p>

        <div className="mt-5 space-y-4">
          {(
            [
              ["ticketAssigned", "notifyTicketAssigned"],
              ["publicReply", "notifyPublicReply"],
              ["statusChanged", "notifyStatusChanged"],
              ["priorityChanged", "notifyPriorityChanged"],
            ] as const
          ).map(([key, inputName]) => (
            <label key={key} htmlFor={`settings-${inputName}`} className="flex items-start gap-3">
              <input
                id={`settings-${inputName}`}
                name={inputName}
                type="checkbox"
                value="true"
                defaultChecked={initialSettings.notifications[key]}
                disabled={disabled}
                className="mt-1 size-4 rounded border border-border"
              />
              <span>
                <span className="block text-sm font-medium">
                  {settingsDictionary.notificationLabels[key].label}
                </span>
                <span className="block text-xs text-muted">
                  {settingsDictionary.notificationLabels[key].description}
                </span>
              </span>
            </label>
          ))}
        </div>
        {notificationsError}
      </section>

      {versionError}

      <div className="flex flex-wrap items-center gap-3">
        {canUpdate ? (
          <Button type="submit" size="md" disabled={pending}>
            {settingsDictionary.save}
          </Button>
        ) : null}
        {state.status === "success" ? (
          <p role="status" className="text-sm text-success">
            {settingsDictionary.saved}
          </p>
        ) : null}
      </div>

      {formErrorMessage ? (
        <p role="alert" className="text-sm text-danger">
          {formErrorMessage}
        </p>
      ) : null}
    </form>
  );
}
