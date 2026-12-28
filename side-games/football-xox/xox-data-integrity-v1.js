(() => {
  'use strict';

  // The backend staging script applies the same evidence as the browser.
  if(typeof window==='undefined' && typeof module!=='undefined'){
    module.exports={mergeSupplement,mergeVerifiedCorrections};
    return;
  }
  const nativeFetch = window.fetch.bind(window);
  const PLAYER_FILE_RE = /(?:^|\/)xox-players\.json(?:[?#]|$)/;
  const SUPPLEMENT_URL = '../data/master/xox-club-supplement.json?v=20261220-played-only-v2';
  const CORRECTION_URL = '../data/master/xox-player-corrections.json?v=20261203-career-evidence-v2';

  const supplementPromise = nativeFetch(SUPPLEMENT_URL, {cache:'no-cache'})
    .then(response => response.ok ? response.json() : null)
    .catch(error => {
      console.warn('[NEON XI XOX] club supplement unavailable', error);
      return null;
    });

  const correctionPromise = nativeFetch(CORRECTION_URL, {cache:'no-cache'})
    .then(response => response.ok ? response.json() : null)
    .catch(error => {
      console.warn('[NEON XI XOX] player correction unavailable', error);
      return null;
    });

  function mergeSupplement(players, supplement) {
    if (!Array.isArray(players) || !supplement?.players) return {players, enriched:0, clubLinks:0};
    let enriched = 0;
    let clubLinks = 0;
    for (const player of players) {
      const extra = supplement.players[String(player?.id)];
      if (!Array.isArray(extra) || !extra.length) continue;
      const before = new Set(Array.isArray(player.clubs) ? player.clubs : []);
      const merged = new Set(before);
      extra.forEach(club => club && merged.add(club));
      const added = merged.size - before.size;
      if (added > 0) {
        player.clubs = [...merged].sort((a,b)=>String(a).localeCompare(String(b),'tr'));
        enriched += 1;
        clubLinks += added;
      }
    }
    return {players, enriched, clubLinks};
  }

  function mergeVerifiedCorrections(players, document) {
    const rows = Array.isArray(players) ? players : [];
    const corrections = document?.players || {};
    let corrected = 0;
    let addedClubLinks = 0;
    for (const player of rows) {
      const item = corrections[String(player?.id)];
      if (!item) continue;
      const sourceUrl = String(item.source_url || '');
      const verifiedAt = String(item.verified_at || '');
      if (!/^https:\/\//i.test(sourceUrl) || !/^\d{4}-\d{2}-\d{2}$/.test(verifiedAt)) continue;
      if (typeof item.currentClub === 'string' && item.currentClub.trim()) {
        player.currentClub = item.currentClub.trim();
      }
      if (Array.isArray(item.clubs)) {
        const before = new Set(Array.isArray(player.clubs) ? player.clubs : []);
        const correctedClubs = [...new Set(item.clubs.filter(club => typeof club === 'string' && club.trim()).map(club => club.trim()))];
        addedClubLinks += correctedClubs.filter(club => !before.has(club)).length;
        player.clubs = correctedClubs.sort((a,b)=>String(a).localeCompare(String(b),'tr'));
      }
      if (Array.isArray(item.leagues)) {
        player.leagues = [...new Set(item.leagues.filter(league => typeof league === 'string' && league.trim()).map(league => league.trim()))]
          .sort((a,b)=>String(a).localeCompare(String(b),'tr'));
      }
      // Additive evidence must not erase independently established career links.
      for (const [field, additions] of [['clubs', item.addClubs], ['leagues', item.addLeagues]]) {
        if (!Array.isArray(additions)) continue;
        const before = new Set(Array.isArray(player[field]) ? player[field] : []);
        const combined = new Set(before);
        for (const value of additions) if (typeof value === 'string' && value.trim()) combined.add(value.trim());
        if (field === 'clubs') addedClubLinks += combined.size - before.size;
        player[field] = [...combined].sort((a,b)=>String(a).localeCompare(String(b),'tr'));
      }
      player.verifiedCorrection = {verifiedAt, sourceUrl};
      corrected += 1;
    }
    return {players:rows, corrected, addedClubLinks};
  }

  async function enrich(players) {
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
    return corrected;
  }

  window.loadXoxPlayers = async function () {
    const rows = await window.loadPlayerRows('../data/master/xox-players.slim.json');
    return (await enrich(rows)).players;
  };

  window.fetch = async function xoxIntegrityFetch(input, init) {
    const url = typeof input === 'string' ? input : String(input?.url || '');
    const response = await nativeFetch(input, init);
    if (!PLAYER_FILE_RE.test(url) || !response.ok) return response;
    try {
      const players = await response.clone().json();
      const corrected = await enrich(players);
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