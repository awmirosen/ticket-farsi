"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState, type ChangeEvent } from "react";

import { createInternalNoteAction, createPublicMessageAction } from "@/actions/messages";
import { Button } from "@/components/ui/button";
import type { Dictionary, Locale } from "@/i18n/config";
import { formatAttachmentTemplate, validateSelectedAttachments } from "@/lib/attachments/client";
import type { AttachmentLimits } from "@/lib/attachments/limits";
import type { MessageActionState } from "@/lib/validation/messages";
import type { TicketErrorCode } from "@/lib/validation/tickets";
import { cn } from "@/lib/utils";

const initialState: MessageActionState = { status: "idle" };

const ACCEPTED_ATTACHMENTS =
  ".pdf,.png,.jpg,.jpeg,.webp,.txt,application/pdf,image/png,image/jpeg,image/webp,text/plain";

type TicketMessageComposerProps = {
  ticketId: string;
  kind: "PUBLIC" | "INTERNAL";
  dictionary: Dictionary["tickets"];
  locale: Locale;
  maxBodyLength: number;
  attachmentLimits: AttachmentLimits;
};

export function TicketMessageComposer({
  ticketId,
  kind,
  dictionary,
  locale,
  maxBodyLength,
  attachmentLimits,
}: TicketMessageComposerProps) {
  const router = useRouter();
  const fieldId = useId();
  const isInternal = kind === "INTERNAL";
  const conversation = dictionary.conversation;
  const action = isInternal ? createInternalNoteAction : createPublicMessageAction;
  const [state, formAction, actionPending] = useActionState(
    action.bind(null, ticketId),
    initialState,
  );

  const [fileError, setFileError] = useState<TicketErrorCode | null>(null);
  const [uploadError, setUploadError] = useState<TicketErrorCode | null>(null);
  const [uploading, setUploading] = useState(false);

  const formRef = useRef<HTMLFormElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const selectedFilesRef = useRef<File[]>([]);
  const handledMessageIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (state.status !== "success" || handledMessageIdRef.current === state.messageId) {
      return;
    }

    handledMessageIdRef.current = state.messageId;
    const files = selectedFilesRef.current;
    selectedFilesRef.current = [];
    setFileError(null);
    setUploadError(null);
    formRef.current?.reset();

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }

    if (files.length === 0) {
      router.refresh();
      return;
    }

    const uploadAttachments = async () => {
      setUploading(true);

      try {
        const uploadData = new FormData();
        for (const file of files) {
          uploadData.append("files", file);
        }

        const response = await fetch(
          `/api/messages/${encodeURIComponent(state.messageId)}/attachments`,
          {
            method: "POST",
            body: uploadData,
          },
        );

        if (!response.ok) {
          let code: TicketErrorCode = "UNKNOWN";

          try {
            const payload = (await response.json()) as { error?: unknown };
            if (
              typeof payload.error === "string" &&
              Object.prototype.hasOwnProperty.call(dictionary.errors, payload.error)
            ) {
              code = payload.error as TicketErrorCode;
            }
          } catch {
            // Keep the generic error code for non-JSON responses.
          }

          setUploadError(code);
        }
      } catch {
        setUploadError("UNKNOWN");
      } finally {
        setUploading(false);
        router.refresh();
      }
    };

    void uploadAttachments();
  }, [dictionary.errors, router, state]);

  function handleFilesChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    selectedFilesRef.current = files;
    setFileError(null);
    setUploadError(null);

    const validationError = validateSelectedAttachments(files, attachmentLimits);
    if (validationError) {
      setFileError(validationError);
    }
  }

  const bodyErrors = state.status === "error" ? state.fieldErrors?.body : undefined;
  const bodyErrorMessage =
    bodyErrors && bodyErrors.length > 0
      ? bodyErrors
          .map(
            (code) =>
              dictionary.fieldErrors[code as keyof typeof dictionary.fieldErrors] ??
              dictionary.fieldErrors.invalid,
          )
          .join(" ")
      : null;
  const formErrorMessage =
    state.status === "error" && !bodyErrorMessage
      ? formatAttachmentTemplate(dictionary.errors[state.code], attachmentLimits, locale)
      : null;
  const fileErrorMessage = fileError
    ? formatAttachmentTemplate(dictionary.errors[fileError], attachmentLimits, locale)
    : null;
  const uploadErrorMessage = uploadError
    ? formatAttachmentTemplate(dictionary.errors[uploadError], attachmentLimits, locale)
    : null;
  const showSuccess = state.status === "success" && !actionPending && !uploading && !uploadError;

  return (
    <form
      ref={formRef}
      action={formAction}
      className={cn(
        "space-y-4 rounded-card border p-4",
        isInternal ? "border-warning bg-surface-muted" : "border-border bg-surface-muted",
      )}
    >
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-semibold">
            {isInternal ? conversation.internalFormTitle : conversation.publicFormTitle}
          </h3>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-xs",
              isInternal ? "border border-warning text-foreground" : "bg-surface",
            )}
          >
            {isInternal ? conversation.internalLabel : conversation.publicLabel}
          </span>
        </div>
        <p className="mt-1 text-sm text-muted">
          {isInternal ? conversation.internalFormHint : conversation.publicFormHint}
        </p>
      </div>

      <div>
        <label htmlFor={`${fieldId}-body`} className="text-sm font-medium">
          {conversation.bodyLabel}
        </label>
        <textarea
          id={`${fieldId}-body`}
          name="body"
          required
          rows={4}
          maxLength={maxBodyLength}
          placeholder={
            isInternal ? conversation.internalPlaceholder : conversation.publicPlaceholder
          }
          aria-invalid={bodyErrorMessage ? true : undefined}
          aria-describedby={bodyErrorMessage ? `${fieldId}-body-error` : undefined}
          className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted"
        />
        {bodyErrorMessage ? (
          <p id={`${fieldId}-body-error`} role="alert" className="mt-1 text-sm text-danger">
            {bodyErrorMessage}
          </p>
        ) : null}
      </div>

      <div>
        <label htmlFor={`${fieldId}-files`} className="text-sm font-medium">
          {conversation.attachmentsFieldLabel}
        </label>
        <input
          ref={fileInputRef}
          id={`${fieldId}-files`}
          type="file"
          multiple
          accept={ACCEPTED_ATTACHMENTS}
          onChange={handleFilesChange}
          disabled={actionPending || uploading}
          aria-invalid={fileErrorMessage ? true : undefined}
          aria-describedby={
            fileErrorMessage
              ? `${fieldId}-files-hint ${fieldId}-files-error`
              : `${fieldId}-files-hint`
          }
          className="mt-1 block w-full text-sm text-muted file:me-3 file:rounded-full file:border-0 file:bg-surface file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-foreground"
        />
        <p id={`${fieldId}-files-hint`} className="mt-1 text-xs text-muted">
          {formatAttachmentTemplate(conversation.attachmentsHint, attachmentLimits, locale)}
        </p>
        {fileErrorMessage ? (
          <p id={`${fieldId}-files-error`} role="alert" className="mt-1 text-sm text-danger">
            {fileErrorMessage}
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="md" disabled={actionPending || uploading || Boolean(fileError)}>
          {actionPending
            ? conversation.sending
            : uploading
              ? conversation.uploading
              : isInternal
                ? conversation.addInternal
                : conversation.sendPublic}
        </Button>
        {showSuccess ? (
          <p role="status" className="text-sm text-success">
            {conversation.sent}
          </p>
        ) : null}
      </div>

      {formErrorMessage ? (
        <p role="alert" className="text-sm text-danger">
          {formErrorMessage}
        </p>
      ) : null}
      {uploadErrorMessage ? (
        <p role="alert" className="text-sm text-danger">
          {uploadErrorMessage}
        </p>
      ) : null}
    </form>
  );
}
