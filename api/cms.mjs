import { handleRequest } from '../cms/server.mjs';

export default function handler(req, res) {
  // The filesystem router sends public page paths to this function.
  const rewritten = req.query?.__cms_path;
  const path = Array.isArray(rewritten) ? rewritten.at(-1) : rewritten;
  return handleRequest(req, res, typeof path === 'string' ? '/' + path : undefined);
}
