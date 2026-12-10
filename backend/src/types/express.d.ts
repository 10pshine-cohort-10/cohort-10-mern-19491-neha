/** The authenticated principal attached by the auth middleware. */
export interface AuthUser {
  /** User id (the JWT `sub` claim). */
  id: string;
  /** Unique token id (the JWT `jti` claim), used for revocation. */
  jti: string;
  /** Token expiry as a Unix timestamp in seconds (the JWT `exp` claim). */
  exp: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}
