"use client";

import { useActionState } from "react";

import {
  assignTicketAction,
  createTicketAction,
  updateTicketCategoryAction,
  updateTicketPriorityAction,
  updateTicketStatusAction,
} from "@/actions/tickets";
import { Button } from "@/components/ui/button";
import type { TicketPriority, TicketStatus } from "@/generated/prisma/enums";
import type { Dictionary } from "@/i18n/config";
import type { TicketActionState } from "@/lib/validation/tickets";

const inputClass =
  "mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted";

const initialState: TicketActionState = { status: "idle" };

const priorities = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;

export type TicketCategoryOption = {
  id: string;
  label: string;
  isActive: boolean;
};

export type TicketAssigneeOption = {
  id: string;
  name: string;
};

function fieldErrorCodes(state: TicketActionState, field: string) {
  const codes = state.status === "error" ? state.fieldErrors?.[field] : undefined;
  return codes && codes.length > 0 ? codes : null;
}

function fieldError(
  state: TicketActionState,
  dictionary: Dictionary["tickets"],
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

function formError(state: TicketActionState, dictionary: Dictionary["tickets"]) {
  if (state.status !== "error") {
    return null;
  }

  if (state.fieldErrors && Object.keys(state.fieldErrors).length > 0) {
    return null;
  }

  return (
    <p role="alert" className="text-sm text-danger">
      {dictionary.errors[state.code]}
    </p>
  );
}

function formSuccess(state: TicketActionState, dictionary: Dictionary["tickets"]) {
  if (state.status !== "success") {
    return null;
  }

  return (
    <p role="status" className="text-sm text-success">
      {dictionary.detail.saved}
    </p>
  );
}

type CreateTicketFormProps = {
  categories: TicketCategoryOption[];
  dictionary: Dictionary["tickets"];
};

export function CreateTicketForm({ categories, dictionary }: CreateTicketFormProps) {
  const [state, formAction, pending] = useActionState(createTicketAction, initialState);
  const titleError = fieldErrorCodes(state, "title");
  const descriptionError = fieldErrorCodes(state, "description");
  const categoryError = fieldErrorCodes(state, "categoryId");

  return (
    <form action={formAction} className="space-y-5">
      <div>
        <label htmlFor="ticket-title" className="text-sm font-medium">
          {dictionary.form.title}
        </label>
        <input
          id="ticket-title"
          name="title"
          type="text"
          required
          maxLength={200}
          placeholder={dictionary.form.titlePlaceholder}
          aria-invalid={titleError ? true : undefined}
          aria-describedby={
            titleError ? "ticket-title-hint ticket-title-error" : "ticket-title-hint"
          }
          className={inputClass}
        />
        <p id="ticket-title-hint" className="mt-1 text-xs text-muted">
          {dictionary.form.titleHint}
        </p>
        {fieldError(state, dictionary, "title", "ticket-title-error")}
      </div>

      <div>
        <label htmlFor="ticket-description" className="text-sm font-medium">
          {dictionary.form.description}
        </label>
        <textarea
          id="ticket-description"
          name="description"
          required
          rows={8}
          maxLength={10_000}
          placeholder={dictionary.form.descriptionPlaceholder}
          aria-invalid={descriptionError ? true : undefined}
          aria-describedby={
            descriptionError
              ? "ticket-description-hint ticket-description-error"
              : "ticket-description-hint"
          }
          className={inputClass}
        />
        <p id="ticket-description-hint" className="mt-1 text-xs text-muted">
          {dictionary.form.descriptionHint}
        </p>
        {fieldError(state, dictionary, "description", "ticket-description-error")}
      </div>

      <div>
        <label htmlFor="ticket-category" className="text-sm font-medium">
          {dictionary.form.category}
        </label>
        <select
          id="ticket-category"
          name="categoryId"
          required
          defaultValue=""
          aria-invalid={categoryError ? true : undefined}
          aria-describedby={categoryError ? "ticket-category-error" : undefined}
          className={inputClass}
        >
          <option value="" disabled>
            {dictionary.form.categoryPlaceholder}
          </option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.label}
            </option>
          ))}
        </select>
        {fieldError(state, dictionary, "categoryId", "ticket-category-error")}
      </div>

      {categories.length === 0 ? (
        <p className="text-sm text-muted">{dictionary.form.noCategories}</p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="md" disabled={pending || categories.length === 0}>
          {dictionary.form.submit}
        </Button>
      </div>
      {formError(state, dictionary)}
    </form>
  );
}

type StatusFormProps = {
  ticketId: string;
  currentStatus: TicketStatus;
  allowedNextStatuses: readonly TicketStatus[];
  dictionary: Dictionary["tickets"];
};

export function TicketStatusForm({
  ticketId,
  currentStatus,
  allowedNextStatuses,
  dictionary,
}: StatusFormProps) {
  const [state, formAction, pending] = useActionState(
    updateTicketStatusAction.bind(null, ticketId),
    initialState,
  );
  const statusError = fieldErrorCodes(state, "status");
  const options = allowedNextStatuses.length > 0 ? allowedNextStatuses : [currentStatus];

  return (
    <form action={formAction} className="space-y-4">
      <div>
        <label htmlFor="ticket-status" className="text-sm font-medium">
          {dictionary.detail.statusTitle}
        </label>
        <select
          id="ticket-status"
          name="status"
          defaultValue={options[0]}
          aria-invalid={statusError ? true : undefined}
          aria-describedby={statusError ? "ticket-status-error" : undefined}
          className={inputClass}
        >
          {options.map((status) => (
            <option key={status} value={status}>
              {dictionary.statuses[status]}
            </option>
          ))}
        </select>
        {fieldError(state, dictionary, "status", "ticket-status-error")}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="md" disabled={pending || allowedNextStatuses.length === 0}>
          {dictionary.detail.statusSubmit}
        </Button>
        {formSuccess(state, dictionary)}
      </div>
      {formError(state, dictionary)}
    </form>
  );
}

type PriorityFormProps = {
  ticketId: string;
  currentPriority: TicketPriority;
  dictionary: Dictionary["tickets"];
};

export function TicketPriorityForm({ ticketId, currentPriority, dictionary }: PriorityFormProps) {
  const [state, formAction, pending] = useActionState(
    updateTicketPriorityAction.bind(null, ticketId),
    initialState,
  );
  const priorityError = fieldErrorCodes(state, "priority");

  return (
    <form action={formAction} className="space-y-4">
      <div>
        <label htmlFor="ticket-priority" className="text-sm font-medium">
          {dictionary.detail.priorityTitle}
        </label>
        <select
          id="ticket-priority"
          name="priority"
          defaultValue={currentPriority}
          aria-invalid={priorityError ? true : undefined}
          aria-describedby={priorityError ? "ticket-priority-error" : undefined}
          className={inputClass}
        >
          {priorities.map((priority) => (
            <option key={priority} value={priority}>
              {dictionary.priorities[priority]}
            </option>
          ))}
        </select>
        {fieldError(state, dictionary, "priority", "ticket-priority-error")}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="md" disabled={pending}>
          {dictionary.detail.prioritySubmit}
        </Button>
        {formSuccess(state, dictionary)}
      </div>
      {formError(state, dictionary)}
    </form>
  );
}

type CategoryFormProps = {
  ticketId: string;
  currentCategory: TicketCategoryOption;
  categories: TicketCategoryOption[];
  dictionary: Dictionary["tickets"];
};

export function TicketCategoryForm({
  ticketId,
  currentCategory,
  categories,
  dictionary,
}: CategoryFormProps) {
  const [state, formAction, pending] = useActionState(
    updateTicketCategoryAction.bind(null, ticketId),
    initialState,
  );
  const categoryError = fieldErrorCodes(state, "categoryId");
  const options = categories.some((category) => category.id === currentCategory.id)
    ? categories
    : [
        {
          ...currentCategory,
          label: `${currentCategory.label} (${dictionary.detail.inactiveCategory})`,
        },
        ...categories,
      ];

  return (
    <form action={formAction} className="space-y-4">
      <div>
        <label htmlFor="ticket-category-change" className="text-sm font-medium">
          {dictionary.detail.categoryTitle}
        </label>
        <select
          id="ticket-category-change"
          name="categoryId"
          defaultValue={currentCategory.id}
          aria-invalid={categoryError ? true : undefined}
          aria-describedby={categoryError ? "ticket-category-change-error" : undefined}
          className={inputClass}
        >
          {options.map((category) => (
            <option key={category.id} value={category.id}>
              {category.label}
            </option>
          ))}
        </select>
        {fieldError(state, dictionary, "categoryId", "ticket-category-change-error")}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="md" disabled={pending}>
          {dictionary.detail.categorySubmit}
        </Button>
        {formSuccess(state, dictionary)}
      </div>
      {formError(state, dictionary)}
    </form>
  );
}

type AssignmentFormProps = {
  ticketId: string;
  currentAssignee: { id: string; name: string; isActive: boolean } | null;
  agents: TicketAssigneeOption[];
  dictionary: Dictionary["tickets"];
};

export function TicketAssignmentForm({
  ticketId,
  currentAssignee,
  agents,
  dictionary,
}: AssignmentFormProps) {
  const [state, formAction, pending] = useActionState(
    assignTicketAction.bind(null, ticketId),
    initialState,
  );
  const assigneeError = fieldErrorCodes(state, "assigneeId");
  const hasCurrentInAgents =
    currentAssignee !== null && agents.some((agent) => agent.id === currentAssignee.id);
  const options = [...agents];

  if (currentAssignee && !hasCurrentInAgents) {
    options.unshift({
      id: currentAssignee.id,
      name: currentAssignee.isActive
        ? currentAssignee.name
        : `${currentAssignee.name} (${dictionary.detail.inactiveAssignee})`,
    });
  }

  return (
    <form action={formAction} className="space-y-4">
      <div>
        <label htmlFor="ticket-assignee" className="text-sm font-medium">
          {dictionary.detail.assignmentTitle}
        </label>
        <select
          id="ticket-assignee"
          name="assigneeId"
          defaultValue={currentAssignee?.id ?? ""}
          aria-invalid={assigneeError ? true : undefined}
          aria-describedby={assigneeError ? "ticket-assignee-error" : undefined}
          className={inputClass}
        >
          <option value="">{dictionary.detail.unassigned}</option>
          {options.map((agent) => (
            <option key={agent.id} value={agent.id}>
              {agent.name}
            </option>
          ))}
        </select>
        {fieldError(state, dictionary, "assigneeId", "ticket-assignee-error")}
      </div>

      {agents.length === 0 && !currentAssignee ? (
        <p className="text-sm text-muted">{dictionary.detail.noAssignableAgents}</p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="md" disabled={pending}>
          {dictionary.detail.assignmentSubmit}
        </Button>
        {formSuccess(state, dictionary)}
      </div>
      {formError(state, dictionary)}
    </form>
  );
}
