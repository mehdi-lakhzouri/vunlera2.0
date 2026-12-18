"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { mockSystemServices } from "@/data/mock"
import { RefreshCw, Server, AlertTriangle, CheckCircle, XCircle, Clock } from "lucide-react"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import { LineChart, Line, XAxis, YAxis, CartesianGrid } from "recharts"

const latencyData = [
  { time: "10:00", api: 20, db: 4, zap: 60 },
  { time: "10:01", api: 22, db: 5, zap: 65 },
  { time: "10:02", api: 19, db: 4, zap: 58 },
  { time: "10:03", api: 25, db: 6, zap: 72 },
  { time: "10:04", api: 23, db: 5, zap: 67 },
  { time: "10:05", api: 21, db: 4, zap: 63 },
]

const chartConfig = {
  api: { label: "API", color: "var(--chart-1)" },
  db: { label: "Database", color: "var(--chart-2)" },
  zap: { label: "ZAP", color: "var(--chart-3)" },
} as const

export default function SystemHealthPage() {
  const unhealthy = mockSystemServices.filter(s => s.status !== "healthy")

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">System Health</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Monitor all platform dependencies and services</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => toast.info("Refreshing...")}><RefreshCw className="size-4" />Refresh</Button>
      </div>

      {unhealthy.length > 0 && (
        <Alert variant="destructive" className="border-red-500/50">
          <AlertTriangle className="size-4" />
          <AlertTitle>Service Issues Detected</AlertTitle>
          <AlertDescription>
            {unhealthy.map(s => `${s.name} (${s.status})`).join(", ")} require attention.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="pt-4 flex items-center gap-3">
            <CheckCircle className="size-8 text-green-500" />
            <div><div className="text-2xl font-bold">{mockSystemServices.filter(s => s.status === "healthy").length}</div><div className="text-xs text-muted-foreground">Healthy</div></div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 flex items-center gap-3">
            <AlertTriangle className="size-8 text-yellow-500" />
            <div><div className="text-2xl font-bold">{mockSystemServices.filter(s => s.status === "degraded").length}</div><div className="text-xs text-muted-foreground">Degraded</div></div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 flex items-center gap-3">
            <XCircle className="size-8 text-red-500" />
            <div><div className="text-2xl font-bold">{mockSystemServices.filter(s => s.status === "down").length}</div><div className="text-xs text-muted-foreground">Down</div></div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 flex items-center gap-3">
            <Server className="size-8 text-muted-foreground" />
            <div><div className="text-2xl font-bold">{mockSystemServices.length}</div><div className="text-xs text-muted-foreground">Total Services</div></div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Service Latency (ms)</CardTitle>
          <CardDescription>Real-time response times for key services</CardDescription>
        </CardHeader>
        <CardContent>
          <ChartContainer config={chartConfig} className="h-[160px]">
            <LineChart data={latencyData} accessibilityLayer>
              <CartesianGrid vertical={false} className="stroke-border" />
              <XAxis dataKey="time" tickLine={false} axisLine={false} className="text-xs" />
              <YAxis tickLine={false} axisLine={false} className="text-xs" />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Line type="monotone" dataKey="api" stroke="var(--color-api)" dot={false} strokeWidth={2} />
              <Line type="monotone" dataKey="db" stroke="var(--color-db)" dot={false} strokeWidth={2} />
              <Line type="monotone" dataKey="zap" stroke="var(--color-zap)" dot={false} strokeWidth={2} />
            </LineChart>
          </ChartContainer>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {mockSystemServices.map(svc => (
          <Card key={svc.id} className={cn(svc.status === "down" ? "border-red-500/30" : svc.status === "degraded" ? "border-yellow-500/30" : "")}>
            <CardContent className="pt-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className={cn("size-3 rounded-full shrink-0 mt-0.5", svc.status === "healthy" ? "bg-green-500" : svc.status === "degraded" ? "bg-yellow-500" : "bg-red-500")} />
                  <div>
                    <p className="text-sm font-semibold">{svc.name}</p>
                    <p className="text-xs text-muted-foreground">v{svc.version}</p>
                  </div>
                </div>
                <Badge variant="outline" className={cn("text-xs", svc.status === "healthy" ? "bg-green-500/10 text-green-600 border-green-500/30" : svc.status === "degraded" ? "bg-yellow-500/10 text-yellow-600 border-yellow-500/30" : "bg-red-500/10 text-red-600 border-red-500/30")}>
                  {svc.status}
                </Badge>
              </div>
              <div className="mt-3 space-y-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Latency: {svc.latency}ms</span>
                  <div className="flex items-center gap-1"><Clock className="size-3" />{new Date(svc.last_check).toLocaleTimeString()}</div>
                </div>
                {svc.status !== "down" && (
                  <Progress value={svc.status === "healthy" ? 100 : 40} className={cn("h-1.5", svc.status === "degraded" && "[&>div]:bg-yellow-500")} />
                )}
                {svc.error && <p className="text-xs text-destructive mt-2">{svc.error}</p>}
              </div>
              {svc.status !== "healthy" && (
                <Button variant="outline" size="sm" className="mt-3 w-full" onClick={() => toast.info(`Restarting ${svc.name}...`)}>
                  <RefreshCw className="size-3.5" />Restart Service
                </Button>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
