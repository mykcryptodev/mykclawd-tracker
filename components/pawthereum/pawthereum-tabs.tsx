"use client";

import { Suspense, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Tabs } from "@/components/ui/tabs";

function LinkedTabs({ children }: { children: ReactNode }) {
  const params = useSearchParams();
  const tab = params.get("tab") === "recovery" ? "recovery" : "donations";

  function select(value: string) {
    if (value === tab) return;
    const url = new URL(window.location.href);
    if (value === "recovery") url.searchParams.set("tab", value);
    else url.searchParams.delete("tab");
    window.history.pushState(null, "", url.href);
  }

  return (
    <Tabs value={tab} onValueChange={select} className="gap-6">
      {children}
    </Tabs>
  );
}

export function PawthereumTabs({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<Tabs defaultValue="donations" className="gap-6">{children}</Tabs>}>
      <LinkedTabs>{children}</LinkedTabs>
    </Suspense>
  );
}
