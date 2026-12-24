/**
 * Cloudflare Pages に届いた API のリクエストを、Cloud Run へ転送する。
 *
 * Pages の `_redirects` は外部の URL へ転送できないため、Pages Functions で行う。
 * 転送するパスは、このフォルダーのファイルの置き場所で決まる（api/・auth/・health）。
 *
 * CLOUD_RUN_URL と INTERNAL_SECRET は、Cloudflare ダッシュボードで環境ごとに登録する
 * （手順: docs/deployment.md）。
 */

interface PagesContext {
  request: Request;
  env: {
    CLOUD_RUN_URL?: string;
    INTERNAL_SECRET?: string;
  };
}

export async function proxyToCloudRun({ request, env }: PagesContext): Promise<Response> {
  if (!env.CLOUD_RUN_URL) {
    throw new Error("CLOUD_RUN_URL is not set");
  }
  const { pathname, search } = new URL(request.url);
  // new URL(pathname, base) は使わない。"//" で始まるパスが別のホストとして解釈され、
  // 秘密値を外部へ送ってしまう
  const target = new URL(env.CLOUD_RUN_URL).origin + pathname + search;

  const upstream = new Request(target, request);
  upstream.headers.set("X-Internal-Secret", env.INTERNAL_SECRET ?? "");
  // CF-Connecting-IP は Cloudflare が書き換えることがあるため、別の名前で渡す
  upstream.headers.set("X-Client-IP", request.headers.get("CF-Connecting-IP") ?? "");

  return fetch(upstream, { redirect: "manual" });
}
