/**
 * Builds a deterministic recipient list and always removes the acting user.
 * Duplicate recipients (for example a creator who is also the assignee) are
 * collapsed so a single event never creates duplicate notifications.
 */
export function notificationRecipients(
  candidates: ReadonlyArray<string | null | undefined>,
  actorId: string,
): string[] {
  const recipients = new Set<string>();

  for (const candidate of candidates) {
    if (typeof candidate !== "string" || candidate.length === 0) {
      continue;
    }

    if (candidate !== actorId) {
      recipients.add(candidate);
    }
  }

  return [...recipients];
}
