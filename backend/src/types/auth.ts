/** Domain types for authentication and user profiles. */

export interface AuthUserView {
  id: string;
  email: string | null;
  emailConfirmed: boolean;
  createdAt: string;
}

export interface Profile {
  id: string;
  displayName: string;
  avatarUrl: string | null;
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
