const REPO_OWNER = 'Ascent0117';
const REPO_NAME = 'Wallpaper-Plus-Plus';

const SHORT_PATH_RE =
  /^(v[0-9]+(?:\.[0-9]+)*)\/(Wallpaper\+\+-[0-9]+(?:\.[0-9]+)*-(?:Setup|Portable)\.exe)$/i;

const PREFIX_PATH_RE = new RegExp(
  `^https?:\\/+github\\.com\\/${REPO_OWNER}\\/${REPO_NAME}\\/releases\\/download\\/(v[0-9]+(?:\\.[0-9]+)*)\\/(Wallpaper\\+\\+-[0-9]+(?:\\.[0-9]+)*-(?:Setup|Portable)\\.exe)$`,
  'i'
);

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Range, If-Range, Cache-Control',
  'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, ETag',
};

function resolveAllowedAsset(pathname) {
  let tail = pathname.replace(/^\/dl\/+/, '');
  try {
    tail = decodeURIComponent(tail);
  } catch {
    return null;
  }

  let match = SHORT_PATH_RE.exec(tail);
  if (!match) {
    match = PREFIX_PATH_RE.exec(tail);
  }
  if (!match) return null;

  const tag = match[1];
  const fileName = match[2];
  return {
    tag,
    fileName,
    upstreamUrl: `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/download/${tag}/${fileName}`,
  };
}

export async function onRequest(context) {
  const { request } = context;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405, headers: CORS_HEADERS });
  }

  const url = new URL(request.url);
  const asset = resolveAllowedAsset(url.pathname);
  if (!asset) {
    return new Response('Not Found', { status: 404, headers: CORS_HEADERS });
  }

  const upstreamHeaders = new Headers();
  upstreamHeaders.set('User-Agent', 'Wallpaper++/Official-CF-Relay');
  const range = request.headers.get('Range');
  if (range) upstreamHeaders.set('Range', range);
  const ifRange = request.headers.get('If-Range');
  if (ifRange) upstreamHeaders.set('If-Range', ifRange);

  let upstream;
  try {
    upstream = await fetch(asset.upstreamUrl, {
      method: request.method,
      headers: upstreamHeaders,
      redirect: 'follow',
    });
  } catch {
    return new Response('Upstream unavailable', { status: 502, headers: CORS_HEADERS });
  }

  if (!upstream.ok && upstream.status !== 206) {
    return new Response(`Upstream returned HTTP ${upstream.status}`, {
      status: upstream.status === 404 ? 404 : 502,
      headers: CORS_HEADERS,
    });
  }

  const resHeaders = new Headers(CORS_HEADERS);
  resHeaders.set('Content-Type', 'application/octet-stream');
  resHeaders.set('Content-Disposition', `attachment; filename="${asset.fileName}"`);
  resHeaders.set('Accept-Ranges', 'bytes');
  resHeaders.set('Cache-Control', 'public, max-age=86400');

  for (const key of ['Content-Length', 'Content-Range', 'ETag', 'Last-Modified']) {
    const val = upstream.headers.get(key);
    if (val) resHeaders.set(key, val);
  }

  return new Response(request.method === 'HEAD' ? null : upstream.body, {
    status: upstream.status,
    headers: resHeaders,
  });
}
