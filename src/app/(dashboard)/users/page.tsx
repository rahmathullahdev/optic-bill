"use client";

import { useEffect } from "react";
import { PageContainer } from "@/components/layout/PageContainer";
import { ProductHeader } from "@/components/products/ProductHeader";
import { UserTable } from "@/components/users/UserTable";
import { UserService, User } from "@/services/user.service";
import { toast } from "sonner";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { useInstantLoad } from "@/hooks/useApi";
import { TableSkeleton } from "@/components/shared/Skeletons";

export default function UsersListPage() {
  // Shows last time's list at once while the current one loads (lib/browser-store).
  const { data: usersResponse, isLoading, error } = useInstantLoad("users", () => UserService.getAll({ limit: 1000 })); // fetch large amount for client table
  const users: User[] = usersResponse?.records || [];

  useEffect(() => {
    if (error) toast.error(error.message || "Failed to load users");
  }, [error]);

  useEffect(() => {
    let isMounted = true;

    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <ProtectedRoute allowedRoles={["ADMIN"]}>
      <PageContainer title="User Management" description="Manage system access and roles for staff.">
        <ProductHeader 
          title="Staff Directory" 
          action={{ label: "Add New User", href: "/users/new" }}
        />
        
        {isLoading ? (
          <TableSkeleton rows={6} cols={5} />
        ) : (
          <UserTable data={users} />
        )}
      </PageContainer>
    </ProtectedRoute>
  );
}
