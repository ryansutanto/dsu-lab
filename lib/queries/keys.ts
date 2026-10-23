// Private keys always include the verified account ID. Auth transitions clear
// this namespace; never cache a profile or booking list under a public key.
export const queryKeys = {
  publicStatus: ["public", "pc-status"] as const,
  private: {
    all: ["private"] as const,
    account: (userId: string) => ["private", userId] as const,
    profile: (userId: string) => ["private", userId, "profile"] as const,
    bookings: (userId: string) => ["private", userId, "bookings"] as const,
    ledger: (userId: string, filters: Record<string, string>) =>
      ["private", userId, "ledger", filters] as const,
  },
};
