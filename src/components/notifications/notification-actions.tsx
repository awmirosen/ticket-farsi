"use client";

import { useActionState } from "react";

import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/actions/notifications";
import { Button } from "@/components/ui/button";
import type { Dictionary } from "@/i18n/config";
import type { NotificationActionState } from "@/lib/validation/notifications";

const initialState: NotificationActionState = { status: "idle" };

type NotificationActionProps = {
  dictionary: Dictionary["notifications"];
};

function actionError(state: NotificationActionState, dictionary: Dictionary["notifications"]) {
  if (state.status !== "error") {
    return null;
  }

  return (
    <p role="alert" className="text-sm text-danger">
      {dictionary.errors[state.code]}
    </p>
  );
}

export function MarkNotificationReadButton({
  notificationId,
  dictionary,
}: NotificationActionProps & { notificationId: string }) {
  const [state, formAction, pending] = useActionState(
    markNotificationReadAction.bind(null, notificationId),
    initialState,
  );

  return (
    <form action={formAction} className="flex flex-col items-end gap-1">
      <Button type="submit" variant="ghost" size="sm" disabled={pending}>
        {dictionary.markRead}
      </Button>
      {state.status === "success" ? (
        <p role="status" className="text-xs text-success">
          {dictionary.markedRead}
        </p>
      ) : null}
      {actionError(state, dictionary)}
    </form>
  );
}

export function MarkAllNotificationsReadButton({ dictionary }: NotificationActionProps) {
  const [state, formAction, pending] = useActionState(markAllNotificationsReadAction, initialState);

  return (
    <form action={formAction} className="flex flex-col items-end gap-1">
      <Button type="submit" variant="primary" size="sm" disabled={pending}>
        {dictionary.markAllRead}
      </Button>
      {state.status === "success" ? (
        <p role="status" className="text-xs text-success">
          {dictionary.allMarkedRead}
        </p>
      ) : null}
      {actionError(state, dictionary)}
    </form>
  );
}
