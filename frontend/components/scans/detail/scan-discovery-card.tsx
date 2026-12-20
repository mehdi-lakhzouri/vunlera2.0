import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Link2 } from "lucide-react";
import type { ScanDiscoverySummary } from "@/lib/scanning/types";
import { InfoRow } from "./scan-info-row";

export function DiscoveryCard({
  discovery,
  onOpenUrls,
  activeSourceScanId,
  onOpenSourceScan,
}: {
  discovery: ScanDiscoverySummary;
  onOpenUrls: () => void;
  /**
   * L-01: for an Active Scan, the frozen passive source its candidates came from.
   * Active Scans perform no discovery of their own, so without this the zeroed
   * counters below read as "nothing was found" rather than "none was attempted".
   */
  activeSourceScanId?: string | null;
  onOpenSourceScan?: () => void;
}) {
  const {
    regularSpider,
    ajaxSpider,
    clientSpider,
    totalDiscoveredUrls,
    sourceCounts,
  } = discovery;
  return (
    <Card>
      <CardContent className="space-y-3 p-4 text-sm">
        <div className="flex items-center justify-between gap-3">
          <span className="font-medium">Discovery</span>
          <Button variant="ghost" size="sm" onClick={onOpenUrls}>
            <Link2 className="size-4" />
            {totalDiscoveredUrls.toLocaleString()} URLs
          </Button>
        </div>
        {activeSourceScanId ? (
          <div className="rounded-xl border bg-muted/25 p-3 text-xs">
            <p className="font-medium">
              No discovery performed during this execution
            </p>
            <p className="mt-1 text-muted-foreground">
              Active Scan attacks a frozen candidate set — the URLs below were
              discovered by its passive source scan.
            </p>
            <Button
              variant="link"
              size="sm"
              className="mt-1 h-auto px-0 font-mono text-xs"
              onClick={onOpenSourceScan}
            >
              {activeSourceScanId}
            </Button>
          </div>
        ) : null}
        <Separator />
        <InfoRow
          label="Regular Spider URLs"
          value={regularSpider.urlCount.toLocaleString()}
        />
        <InfoRow
          label="Regular Spider ZAP id"
          value={regularSpider.zapScanId ?? "—"}
        />
        <InfoRow
          label="Browser Discovery"
          value={
            ajaxSpider.enabled
              ? `on · ${ajaxSpider.urlCount.toLocaleString()} URLs`
              : "off"
          }
        />
        <InfoRow
          label="Client Spider"
          value={
            clientSpider.enabled
              ? `on · ${clientSpider.urlCount.toLocaleString()} URLs`
              : "off"
          }
        />
        {sourceCounts.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {sourceCounts.map((s) => (
              <Badge key={s.source} variant="outline" className="font-mono text-xs">
                {s.source}: {s.count.toLocaleString()}
              </Badge>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
