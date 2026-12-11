/** The authenticated caller, derived ONLY from a cryptographically verified access token. */
export interface Actor {
  userId: string;
  email: string | null;
  /** 'aal1' (password) or 'aal2' (MFA completed in this session) */
  aal: "aal1" | "aal2";
  sessionId: string | null;
  /** Minimal claim set forwarded to Postgres as request.jwt.claims (read by auth.uid()/auth.jwt()). */
  claims: {
    sub: string;
    role: "authenticated";
    aal: "aal1" | "aal2";
    email?: string;
    session_id?: string;
    exp: number;
  };
}
