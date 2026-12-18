"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { Shield, AlertTriangle } from "lucide-react"
import { toast } from "sonner"

const roles = ["Admin", "Pentester", "Viewer"]

const permissions = [
  { id: "manage_users", label: "Manage Users", description: "Create, edit, delete users", Admin: true, Pentester: false, Viewer: false, sensitive: false },
  { id: "manage_projects", label: "Manage Projects", description: "Create and configure projects", Admin: true, Pentester: true, Viewer: false, sensitive: false },
  { id: "manage_targets", label: "Manage Targets", description: "Add and configure scan targets", Admin: true, Pentester: true, Viewer: false, sensitive: false },
  { id: "launch_safe_scan", label: "Launch Safe Scan", description: "Start passive/baseline scans", Admin: true, Pentester: true, Viewer: false, sensitive: false },
  { id: "request_active_scan", label: "Request Active Scan", description: "Submit active scan for approval", Admin: true, Pentester: true, Viewer: false, sensitive: true },
  { id: "approve_active_scan", label: "Approve Active Scan", description: "Approve/reject offensive scan actions", Admin: true, Pentester: false, Viewer: false, sensitive: true },
  { id: "view_reports", label: "View Reports", description: "Access security reports", Admin: true, Pentester: true, Viewer: true, sensitive: false },
  { id: "export_reports", label: "Export Reports", description: "Download report files", Admin: true, Pentester: true, Viewer: false, sensitive: false },
  { id: "view_audit_logs", label: "View Audit Logs", description: "Access audit event logs", Admin: true, Pentester: false, Viewer: false, sensitive: false },
  { id: "manage_integrations", label: "Manage Integrations", description: "Configure ZAP, RAG, and integrations", Admin: true, Pentester: false, Viewer: false, sensitive: true },
]

const roleColors: Record<string, string> = {
  Admin: "bg-red-500/10 text-red-600 border-red-500/30",
  Pentester: "bg-blue-500/10 text-blue-600 border-blue-500/30",
  Viewer: "bg-muted text-muted-foreground border-border",
}

export default function RolesPage() {
  return (
    <TooltipProvider>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Roles & Permissions</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Configure role-based access control for the platform</p>
        </div>

        <Alert>
          <Shield className="size-4" />
          <AlertTitle>RBAC Configuration</AlertTitle>
          <AlertDescription>Changes to permissions take effect immediately for all users assigned to the modified role.</AlertDescription>
        </Alert>

        <div className="grid gap-4 md:grid-cols-3">
          {roles.map(role => (
            <Card key={role}>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base">{role}</CardTitle>
                  <Badge variant="outline" className={cn(roleColors[role])}>{role}</Badge>
                </div>
                <CardDescription className="text-xs">
                  {role === "Admin" ? "Full platform access including security-sensitive actions" :
                   role === "Pentester" ? "Conduct security testing and manage findings" :
                   "Read-only access to approved reports and findings"}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="text-sm text-muted-foreground">
                  {permissions.filter(p => p[role as keyof typeof p] === true).length} permissions granted
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Permission Matrix</CardTitle>
            <CardDescription>Configure permissions for each role</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="rounded-md border overflow-hidden">
              <Table>
                <TableHeader className="bg-muted/30">
                  <TableRow>
                    <TableHead className="text-xs font-semibold uppercase tracking-wider w-[280px]">Permission</TableHead>
                    {roles.map(role => (
                      <TableHead key={role} className="text-xs font-semibold uppercase tracking-wider text-center">
                        <Badge variant="outline" className={cn("text-xs", roleColors[role])}>{role}</Badge>
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {permissions.map((perm, i) => (
                    <TableRow key={perm.id} className={i % 2 === 0 ? "bg-muted/10" : ""}>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-medium">{perm.label}</span>
                          {perm.sensitive && (
                            <Tooltip>
                              <TooltipTrigger asChild><AlertTriangle className="size-3 text-orange-500 cursor-help" /></TooltipTrigger>
                              <TooltipContent>Sensitive — affects offensive capabilities</TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">{perm.description}</p>
                      </TableCell>
                      {roles.map(role => (
                        <TableCell key={role} className="text-center">
                          <Checkbox
                            checked={perm[role as keyof typeof perm] as boolean}
                            disabled={role === "Admin"}
                            onCheckedChange={() => toast.info(`Updated ${perm.label} for ${role}`)}
                          />
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="flex justify-end mt-4">
              <Button onClick={() => toast.success("Permissions saved")}>Save Changes</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </TooltipProvider>
  )
}
