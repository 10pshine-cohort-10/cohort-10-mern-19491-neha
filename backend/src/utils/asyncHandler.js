// @ts-check

/**
 * @typedef {(req: import('express').Request, res: import('express').Response, next: import('express').NextFunction) => Promise<unknown> | unknown} AsyncRequestHandler
 */

/**
 * @param {AsyncRequestHandler} fn
 * @returns {import('express').RequestHandler}
 */
function asyncHandler(fn) {
  return function wrappedHandler(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

module.exports = asyncHandler;
