import { Suspense } from "react";

import { ResetPasswordFormShell } from "@/components/forms/reset-password-form-shell";

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordFormShell />
    </Suspense>
  );
}
