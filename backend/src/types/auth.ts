/** Domain types for authentication and user profiles. */

export interface AuthUserView {
  id: string;
  email: string | null;
  emailConfirmed: boolean;
  createdAt: string;
}

/** Age groups a person can declare at sign-up (mirrors the DB CHECK). */
export type AgeGroup = "under-13" | "13-17" | "18-plus";

/**
 * Guardian consent summary recorded for minor accounts. The guardian's e-mail
 * address is intentionally not part of the persisted profile.
 */
export interface GuardianConsent {
  guardianName: string;
  confirmedAt: string;
}

export interface Profile {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  /** Declared age group; null for accounts created before age was persisted. */
  ageGroup: AgeGroup | null;
  /** Present only for minor accounts whose guardian consented at sign-up. */
  guardianConsent: GuardianConsent | null;
  createdAt: string;
  updatedAt: string;
}

export interface CurrentUserResult {
  user: AuthUserView;
  profile: Profile | null;
}

export interface RegisterResult {
  user: AuthUserView | null;
  /** True when Supabase requires the user to confirm their email first. */
  requiresEmailConfirmation: boolean;
  /** True when a session was established immediately (email confirmation disabled). */
  sessionEstablished: boolean;
}
