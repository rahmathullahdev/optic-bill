import { OpticsLoader } from "@/components/ui/optics-loader";

export default function RootLoading() {
  return (
    <div className="flex h-[100dvh] w-full items-center justify-center bg-background">
      <OpticsLoader size="lg" label="Loading..." />
    </div>
  );
}
