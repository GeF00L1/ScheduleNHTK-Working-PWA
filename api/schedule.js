import { scheduleResponse } from '../server/proxyCore.mjs';

export default async function handler(req, res) {
  const path = new URL(req.url, 'http://localhost').searchParams.get('path') || '/';
  const result = await scheduleResponse(req.method, path, req.headers['if-none-match']);
  result.headers.forEach((value, key) => res.setHeader(key, value));
  res.statusCode = result.status;
  res.end(await result.text());
}
