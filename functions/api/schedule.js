import { scheduleResponse } from '../../server/proxyCore.mjs';

export function onRequest({ request }) {
  const path = new URL(request.url).searchParams.get('path') || '/';
  return scheduleResponse(request.method, path, request.headers.get('if-none-match'));
}
