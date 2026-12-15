import { OpticsLoader } from "@/components/ui/optics-loader";

interface LoadingStateProps {
  text?: string;
}

export function LoadingState({ text = "Loading..." }: LoadingStateProps) {
  return (
    <div className="flex flex-col items-center justify-center p-12 w-full h-full min-h-[220px]">
      <OpticsLoader size="lg" label={text} />
    </div>
  );
}
