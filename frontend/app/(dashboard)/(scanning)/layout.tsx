import { FlaskConical } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

/** The reports. Their API does not exist yet: see `lib/sample-data`. */
export default function ScanningLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-6">
      <Alert>
        <FlaskConical />
        <AlertTitle>Sample data</AlertTitle>
        <AlertDescription>
          Nothing here comes from a real scan: see Findings for those. Actions that save
          or launch something are disabled until their API exists.
        </AlertDescription>
      </Alert>
      {children}
    </div>
  );
}
