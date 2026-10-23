import Link from "next/link";

export default function HomePage() {
  return (
    <section className="max-w-2xl space-y-6" aria-labelledby="page-title">
      <p className="text-sm font-semibold text-muted-foreground">Dongseo University · Campus labs</p>
      <h1 id="page-title" className="text-3xl font-bold leading-tight sm:text-4xl">A place for your next study session.</h1>
      <p className="text-base leading-7 text-muted-foreground">
        Four labs. Sixteen workstations. Campus PC availability and reservations are being prepared.
      </p>
      <Link href="/auth/login" className="inline-flex min-h-11 max-w-full items-center rounded-lg border border-input px-5 py-3 font-semibold underline">
        Campus account access
      </Link>
      {process.env.NODE_ENV === "development" && <p>
        <Link href="/design-system" className="inline-flex min-h-11 items-center underline">View component preview</Link>
      </p>}
    </section>
  );
}
