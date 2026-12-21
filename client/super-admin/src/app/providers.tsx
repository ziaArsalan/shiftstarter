import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "@shared/features/auth/AuthContext";
import { ToastProvider } from "@shared/components/Toast";

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 30_000 },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        {/* No sign-up here (ADR-014); a resent confirmation link returns to the admin home. */}
        <AuthProvider confirmRedirectPath="/admin">{children}</AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
