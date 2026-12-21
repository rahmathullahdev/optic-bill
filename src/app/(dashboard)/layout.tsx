import { AppShell } from "@/components/layout/AppShell";
import { LockScreen } from "@/components/auth/LockScreen";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import UpdateBanner from "@/components/system/UpdateBanner";
import BirthdayOfferTrigger from "@/components/system/BirthdayOfferTrigger";
import { BranchProvider, BranchScope } from "@/contexts/BranchContext";

export default function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ProtectedRoute>
      <LockScreen>
        <BranchProvider>
          <AppShell>
            <BranchScope>{children}</BranchScope>
            <UpdateBanner />
            <BirthdayOfferTrigger />
          </AppShell>
        </BranchProvider>
      </LockScreen>
    </ProtectedRoute>
  );
}
