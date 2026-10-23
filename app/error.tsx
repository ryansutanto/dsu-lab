"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="space-y-4" role="alert">
      <h1 className="text-3xl font-bold">This page could not be loaded.</h1>
      <p>Please try again.</p>
      <Button variant="outline" onClick={reset}>Try again</Button>
    </section>
  );
}
