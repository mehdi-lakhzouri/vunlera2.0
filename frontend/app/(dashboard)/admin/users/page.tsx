"use client"

import * as React from "react"
import { UserPlus } from "lucide-react"

import { InvitationsPanel } from "@/components/invitations/invitations-panel"
import { InviteDialog } from "@/components/invitations/invite-dialog"
import { PageHeader } from "@/components/shared/page-header"
import { PageTabs } from "@/components/shared/page-tabs"
import { Button } from "@/components/ui/button"
import { UsersPanel } from "@/components/users/users-panel"
import { useSession } from "@/lib/auth/session"
import { USERS_PAGE } from "@/lib/navigation"

export default function UsersPage() {
  const canInvite = useSession().can("invitation:manage")
  const [inviting, setInviting] = React.useState(false)
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Users"
        description="Who can use the platform, and who was invited to join."
      >
        {canInvite ? (
          <Button size="sm" onClick={() => setInviting(true)}>
            <UserPlus data-icon="inline-start" /> Invite
          </Button>
        ) : null}
      </PageHeader>
      <PageTabs
        page={USERS_PAGE}
        panels={{ accounts: <UsersPanel />, invitations: <InvitationsPanel /> }}
      />
      <InviteDialog open={inviting} onOpenChange={setInviting} />
    </div>
  )
}
