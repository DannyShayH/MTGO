/** Reserves one email across every Restaurant while it is being invited as staff. */
export const staffEmailLockKey = (email: string) =>
  `staff-email:${email.toLowerCase()}`
