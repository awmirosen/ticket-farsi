import type { TicketStatus } from "@/generated/prisma/enums";
import type { Dictionary, Locale } from "@/i18n/config";
import type { AttachmentLimits } from "@/lib/attachments/limits";
import type { TicketMessageRecord } from "@/lib/repositories/messages";
import type { TicketDetailPermissions } from "@/lib/services/tickets";
import { MESSAGE_BODY_MAX_LENGTH } from "@/lib/validation/messages";
import { cn } from "@/lib/utils";
import { TicketMessageComposer } from "@/components/tickets/message-composer";

type TicketConversationProps = {
  ticketId: string;
  ticketStatus: TicketStatus;
  messages: TicketMessageRecord[];
  permissions: TicketDetailPermissions;
  dictionary: Dictionary["tickets"];
  locale: Locale;
  attachmentLimits: AttachmentLimits;
};

function formatFileSize(bytes: number, locale: Locale): string {
  const intlLocale = locale === "fa" ? "fa-IR" : "en-US";

  if (bytes < 1024) {
    return new Intl.NumberFormat(intlLocale, {
      style: "unit",
      unit: "byte",
      unitDisplay: "short",
      maximumFractionDigits: 0,
    }).format(bytes);
  }

  if (bytes < 1024 * 1024) {
    return new Intl.NumberFormat(intlLocale, {
      style: "unit",
      unit: "kilobyte",
      unitDisplay: "short",
      maximumFractionDigits: 1,
    }).format(bytes / 1024);
  }

  return new Intl.NumberFormat(intlLocale, {
    style: "unit",
    unit: "megabyte",
    unitDisplay: "short",
    maximumFractionDigits: 1,
  }).format(bytes / (1024 * 1024));
}

export function TicketConversation({
  ticketId,
  ticketStatus,
  messages,
  permissions,
  dictionary,
  locale,
  attachmentLimits,
}: TicketConversationProps) {
  const conversation = dictionary.conversation;
  const dateFormatter = new Intl.DateTimeFormat(locale === "fa" ? "fa-IR" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <section className="mt-8 rounded-card border border-border bg-surface p-6">
      <h2 className="text-lg font-semibold">{conversation.title}</h2>
      <p className="mt-1 text-sm text-muted">{conversation.description}</p>

      {messages.length === 0 ? (
        <p className="mt-4 text-sm text-muted">{conversation.empty}</p>
      ) : (
        <ol className="mt-4 space-y-4">
          {messages.map((message) => {
            const isInternal = message.type === "INTERNAL";

            return (
              <li
                key={message.id}
                data-message-type={message.type}
                className={cn(
                  "rounded-card border p-4",
                  isInternal ? "border-warning bg-surface-muted" : "border-border bg-surface",
                )}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-xs",
                        isInternal
                          ? "border border-warning text-foreground"
                          : "bg-surface-muted text-foreground",
                      )}
                    >
                      {isInternal ? conversation.internalLabel : conversation.publicLabel}
                    </span>
                    <span className="text-sm font-medium">{message.author.name}</span>
                    {isInternal ? (
                      <span className="text-xs text-muted">{conversation.internalNotice}</span>
                    ) : null}
                  </div>
                  <time className="text-xs text-muted" dateTime={message.createdAt.toISOString()}>
                    {dateFormatter.format(message.createdAt)}
                  </time>
                </div>

                <p className="mt-3 text-sm break-words whitespace-pre-wrap" dir="auto">
                  {message.body}
                </p>

                {message.attachments.length > 0 ? (
                  <div className="mt-3 border-t border-border pt-3">
                    <p className="text-xs text-muted">{conversation.attachmentsLabel}</p>
                    <ul className="mt-2 space-y-1">
                      {message.attachments.map((attachment) => (
                        <li key={attachment.id}>
                          <a
                            href={`/api/attachments/${encodeURIComponent(attachment.id)}`}
                            className="text-sm break-all text-primary hover:underline"
                          >
                            {attachment.originalName}
                          </a>{" "}
                          <span className="text-xs text-muted">
                            ({formatFileSize(attachment.size, locale)})
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}

      {ticketStatus === "CLOSED" ? (
        <p
          role="status"
          className="mt-6 rounded-card border border-border bg-surface-muted p-4 text-sm text-muted"
        >
          {conversation.closedNotice}
        </p>
      ) : (
        <div className="mt-6 space-y-4">
          {permissions.canCreatePublicMessage ? (
            <TicketMessageComposer
              key="public"
              ticketId={ticketId}
              kind="PUBLIC"
              dictionary={dictionary}
              locale={locale}
              maxBodyLength={MESSAGE_BODY_MAX_LENGTH}
              attachmentLimits={attachmentLimits}
            />
          ) : null}
          {permissions.canCreateInternalNote ? (
            <TicketMessageComposer
              key="internal"
              ticketId={ticketId}
              kind="INTERNAL"
              dictionary={dictionary}
              locale={locale}
              maxBodyLength={MESSAGE_BODY_MAX_LENGTH}
              attachmentLimits={attachmentLimits}
            />
          ) : null}
        </div>
      )}
    </section>
  );
}
