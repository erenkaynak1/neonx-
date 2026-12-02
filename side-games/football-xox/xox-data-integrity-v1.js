(() => {
  'use strict';

  const nativeFetch = window.fetch.bind(window);
  const PLAYER_FILE_RE = /(?:^|\/)xox-players\.json(?:[?#]|$)/;
  const SUPPLEMENT_URL = '../data/master/xox-club-supplement.json?v=20260911-transfer-supplement-v1';
  const CORRECTION_URL = '../data/master/xox-player-corrections.json?v=20261202-salah-league-v1';


  window.fetch = async function xoxIntegrityFetch(input, init) {
    const url = typeof input === 'string' ? input : String(input?.url || '');
    const response = await nativeFetch(input, init);
    if (!PLAYER_FILE_RE.test(url) || !response.ok) return response;
    try {
      const players = await response.clone().json();
      const [supplement, corrections] = await Promise.all([supplementPromise, correctionPromise]);
      const merged = mergeSupplement(players, supplement);
      const corrected = mergeVerifiedCorrections(merged.players, corrections);
      window.NX_XOX_DATA_INTEGRITY = Object.freeze({
        supplementVersion: supplement?.version || null,
        supplementPlayers: Number(supplement?.player_count || 0),
        enrichedPlayers: merged.enriched,
        addedClubLinks: merged.clubLinks + corrected.addedClubLinks,
        verifiedCorrections: corrected.corrected
      });
      const headers = new Headers(response.headers);
      headers.set('content-type','application/json; charset=utf-8');
      headers.delete('content-length');
      return new Response(JSON.stringify(corrected.players), {
        status: response.status,
        statusText: response.statusText,
        headers
      });
    } catch (error) {
      console.warn('[NEON XI XOX] player supplement merge failed', error);
      return response;
    }
  };

})();
