import { OpticsLoader } from "@/components/ui/optics-loader";

export default function DashboardLoading() {
  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center">
      <OpticsLoader size="lg" label="Loading..." />
    </div>
  );
}
