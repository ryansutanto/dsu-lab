import Link from "next/link";

export default function NotFoundPage() {
  return (
    <section className="space-y-4">
      <h1 className="text-3xl font-bold">Page not found</h1>
      <Link href="/" className="inline-flex min-h-11 items-center underline">Return to campus labs</Link>
    </section>
  );
}
