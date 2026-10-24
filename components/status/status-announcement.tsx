export function StatusAnnouncement({ message, announcementKey }: { message: string; announcementKey?: number }) {
  return <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
    <span key={announcementKey}>{message}</span>
  </p>;
}
