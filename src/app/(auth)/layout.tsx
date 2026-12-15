export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-[100dvh] w-full flex items-center justify-center bg-muted/30 p-3 sm:p-4">
      {children}
    </div>
  );
}
