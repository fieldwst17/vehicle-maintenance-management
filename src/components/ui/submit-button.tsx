"use client";

import { createContext, useContext } from "react";
import { useFormStatus } from "react-dom";
import { Button, type ButtonProps } from "./button";

/**
 * Pending flag for forms that dispatch their action from onSubmit (ModalForm / InlineForm, see action-form.tsx):
 * useFormStatus only sees actions passed to <form action>, so those forms provide it here instead.
 */
export const FormPendingContext = createContext(false);

/** Submit button that shows a spinner while its form's server action runs */
export function SubmitButton({ children, pendingText, ...props }: ButtonProps & { pendingText?: string }) {
  const status = useFormStatus();
  const contextPending = useContext(FormPendingContext);
  const pending = status.pending || contextPending;
  return (
    <Button type="submit" loading={pending} {...props}>
      {pending && pendingText ? pendingText : children}
    </Button>
  );
}
