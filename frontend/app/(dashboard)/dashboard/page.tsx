"use client";

import Link from "next/link";
import { ArrowRight, FolderOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function DashboardPage() {
  return (
    <div className="dashboard-enter space-y-6">
      <h1 className="enter-up text-2xl font-semibold tracking-tight">
        Security Overview
      </h1>
      <Card className="enter-left max-w-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FolderOpen className="size-4 text-muted-foreground" /> Projects
          </CardTitle>
          <CardDescription>The engagements you can access</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" size="sm" asChild>
            <Link href="/projects">
              Open projects <ArrowRight className="size-3" />
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
