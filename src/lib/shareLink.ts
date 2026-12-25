// The address a shared game gets. GitHub Pages cannot describe a single game to WhatsApp or X
// (every game address is the same empty page, with status 404), so on the hosted site the link
// goes through the Worker's preview page, which shows the score and leads back here.

/**
 * @param proxyBase where the data proxy is; only a full address has a preview page next to it
 * @param site the site's own address, without a slash at the end
 */
export function shareLink(leagueId: string, gameId: string, lang: string, proxyBase: string | undefined, site: string): string {
  const path = `/mac/${leagueId}/${encodeURIComponent(gameId)}`;
  const hosted = /^(https:\/\/[^/]+)\/proxy\/?$/.exec(proxyBase ?? '');
  return hosted ? `${hosted[1]}${path}${lang === 'en' ? '?l=en' : ''}` : `${site}${path}`;
}
