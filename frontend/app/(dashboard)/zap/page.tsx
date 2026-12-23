"use client"

import { PageHeader } from "@/components/shared/page-header"
import { ZapAdmin } from "@/components/zap/zap-admin"
import { ZapSummary } from "@/components/zap/zap-summary"
import { useSession } from "@/lib/auth/session"

/** Administrators run the connection; everyone else reads a summary. */
export default function ZapPage() {
  const canManage = useSession().can("zap:manage")
  return (
    <div className="dashboard-enter space-y-6">
      <PageHeader
        title="OWASP ZAP"
        description={
          canManage
            ? "The scanner that explores and tests the targets."
            : "The scanner that explores and tests the targets. Only an administrator can change it."
        }
      />
      {canManage ? <ZapAdmin /> : <ZapSummary />}
    </div>
  )
}
