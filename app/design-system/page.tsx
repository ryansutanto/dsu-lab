import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DesignSystemPreview } from "@/components/dev/design-system-preview";

export const metadata: Metadata = { title: "Component preview", robots: { index: false, follow: false } };

export default function DesignSystemPage() {
  // Synthetic ownership examples must never be mistaken for public live data.
  // This developer gallery and its link are entirely absent in production.
  if (process.env.NODE_ENV !== "development") notFound();
  return <DesignSystemPreview />;
}
