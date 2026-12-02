declare module 'cors' {
  import type { RequestHandler } from 'express';

  interface CorsOptions {
    origin?: string | string[] | boolean | RegExp;
    credentials?: boolean;
  }

  function cors(options?: CorsOptions): RequestHandler;
  export = cors;
}
