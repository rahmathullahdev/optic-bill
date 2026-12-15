import { OpticsLoader } from "@/components/ui/optics-loader";

export function SessionLoader() {
  return (
    <div className="flex h-[100dvh] w-full items-center justify-center bg-background">
      <OpticsLoader size="lg" label="Verifying session..." />
    </div>
  );
}
