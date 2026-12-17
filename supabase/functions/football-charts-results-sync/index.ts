import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const API_ROOT = "https://api.football-charts.com/api/v1";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
function obj(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
}
function rows(value: unknown): any[] {
  if (Array.isArray(value)) return value;
  const valueObject = obj(value);
  for (const key of ["matches", "results", "data"]) {
    if (Array.isArray(valueObject[key])) return valueObject[key];
  }
  return [];
}
function normalize(value: string) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
}
function matchDate(match: any): string | null {
  const raw = match.date ?? match.match_date ?? match.kickoff_utc ?? match.date_utc;
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? String(raw).slice(0, 10) : parsed.toISOString().slice(0, 10);
}
function goals(match: any): [number, number] | null {
  const home = match.home_goals ?? match.home_score ?? match.score?.home ?? match.full_time?.home;
  const away = match.away_goals ?? match.away_score ?? match.score?.away ?? match.full_time?.away;
  if (home !== undefined && home !== null && away !== undefined && away !== null &&
      Number.isInteger(Number(home)) && Number.isInteger(Number(away))) {
    return [Number(home), Number(away)];
  }
  const scoreText = typeof match.score === "string" ? match.score :
    typeof match.result === "string" ? match.result : "";
  const found = scoreText.match(/(\d+)\s*[-–:]\s*(\d+)/);
  return found ? [Number(found[1]), Number(found[2])] : null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const apiKey = Deno.env.get("FOOTBALL_CHARTS_API_KEY");
  if (!url || !serviceKey || !apiKey) {
    return json({ ok: false, error: "Server configuration incomplete." }, 503);
  }

  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authorized, error: authError } = await db.rpc("verify_vorscore_cron_secret", {
    candidate: req.headers.get("x-cron-secret"),
  });
  if (authError || authorized !== true) return json({ ok: false, error: "Unauthorized." }, 401);

  try {
    const now = new Date();
    const body = await req.json().catch(() => ({}));
    const targetDate = typeof body.target_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.target_date)
      ? body.target_date : null;
    if (body.target_date && !targetDate) {
      return json({ ok: false, error: "target_date must use YYYY-MM-DD." }, 400);
    }

    // Daily archive window plus every older fixture attached to an overdue pending pick.
    const localToday = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit",
    }).format(now);
    const addDays = (isoDate: string, days: number) => {
      const d = new Date(isoDate + "T12:00:00Z");
      d.setUTCDate(d.getUTCDate() + days);
      return d.toISOString().slice(0, 10);
    };
    const dateFrom = targetDate ?? addDays(localToday, -2);
    const dateTo = targetDate ?? addDays(localToday, -1);

    const { data: overduePicks, error: overdueError } = await db.from("daily_prediction_picks")
      .select("fixture_slug,kickoff_at").eq("result_status", "pending")
      .lt("kickoff_at", now.toISOString()).not("fixture_slug", "is", null).order("kickoff_at", { ascending: true }).limit(5000);
    if (overdueError) throw overdueError;
    const overdueSlugs = [...new Set((overduePicks || []).map((pick: any) => pick.fixture_slug).filter(Boolean))] as string[];

    const fixtureSelect = "slug,provider_fixture_id,league_code,match_date,home_team,away_team,home_score,away_score,result_status";
    const { data: recentFixtures, error: fixtureError } = await db.from("football_charts_matches")
      .select(fixtureSelect).gte("match_date", dateFrom).lte("match_date", dateTo).limit(5000);
    if (fixtureError) throw fixtureError;
    let backlogFixtures: any[] = [];
    if (overdueSlugs.length) {
      const { data, error } = await db.from("football_charts_matches")
        .select(fixtureSelect).in("slug", overdueSlugs).limit(5000);
      if (error) throw error;
      backlogFixtures = data || [];
    }
    const fixtureMap = new Map<string, any>();
    for (const fixture of [...(recentFixtures || []), ...backlogFixtures]) {
      if (fixture.slug) fixtureMap.set(fixture.slug, fixture);
    }
    const fixtureRows = [...fixtureMap.values()];
    const overdueSlugSet = new Set(overdueSlugs);
    const backlogRows = fixtureRows.filter((fixture: any) => overdueSlugSet.has(fixture.slug));
    const unresolvedBacklogRows = backlogRows.filter((fixture: any) =>
      fixture.result_status !== "finished" || fixture.home_score === null || fixture.away_score === null
    );
    const allowedDates = new Set(fixtureRows.map((fixture: any) => fixture.match_date).filter(Boolean));
    // The daily budget is shared with the 99-request full fixture refresh.
    // Two results passes run daily (early morning and evening), each capped at 38.
    // Together they reserve at most 76 results calls + 99 fixture calls = 175/day.
    // Overdue-pick leagues always take priority; archive leagues rotate daily.
    const MAX_RESULT_REQUESTS_PER_RUN = 38;
    const priorityLeagues = [...new Set(
      unresolvedBacklogRows.map((fixture: any) => fixture.league_code).filter(Boolean)
    )] as string[];
    const prioritySet = new Set(priorityLeagues);
    const archiveLeagues = [...new Set(
      fixtureRows.map((fixture: any) => fixture.league_code).filter(Boolean)
    )].filter((league: string) => !prioritySet.has(league)).sort() as string[];
    const rotationDay = Math.floor(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 86400000);
    const rotationStart = archiveLeagues.length ? rotationDay % archiveLeagues.length : 0;
    const rotatedArchiveLeagues = archiveLeagues.length
      ? [...archiveLeagues.slice(rotationStart), ...archiveLeagues.slice(0, rotationStart)]
      : [];
    const selectedLeagues = [
      ...priorityLeagues.slice(0, MAX_RESULT_REQUESTS_PER_RUN),
      ...rotatedArchiveLeagues.slice(0, Math.max(0, MAX_RESULT_REQUESTS_PER_RUN - priorityLeagues.length)),
    ];
    const missingLeagueFixtures = fixtureRows.filter((fixture: any) => !fixture.league_code).length;
    if (!selectedLeagues.length) {
      return json({
        ok: true, dateFrom, dateTo, fixturesInWindow: fixtureRows.length,
        leaguesTargeted: 0, leaguesFetched: 0, resultsUpdated: 0,
        overduePickRows: (overduePicks || []).length,
        overdueFixturesFound: backlogRows.length,
        unresolvedBacklogFixtures: unresolvedBacklogRows.length,
        message: "No cached fixtures or overdue picked fixtures require a results lookup.",
      });
    }

    let budget = false;
    let budgetError: any = null;
    const fullRequestCount = selectedLeagues.length;
    const fullBudget = await db.rpc("reserve_football_charts_api_budget", {
      p_requests: fullRequestCount,
      p_purpose: "results-priority-backlog-rotating-archive",
    });
    budget = fullBudget.data === true;
    budgetError = fullBudget.error;
    if (budgetError) throw budgetError;
    if (!budget) {
      return json({
        ok: false, error: "Daily provider safety budget reached; results import skipped.",
        requestsRequested: fullRequestCount, requestLimit: MAX_RESULT_REQUESTS_PER_RUN, dateFrom, dateTo,
        fixturesInWindow: fixtureRows.length, leaguesTargeted: fullRequestCount,
      }, 429);
    }

    let leaguesFetched = 0, updated = 0, alreadyCurrent = 0;
    let unmatched = 0, ambiguous = 0, missingScores = 0;
    let backlogResultsUpdated = 0;
    const diagnostics: any[] = [];
    const providerRowsByLeague = new Map<string, any[]>();
    const failures: any[] = [];
    const bySlug = new Map(fixtureRows.map((fixture: any) => [fixture.slug, fixture]));
    const byProviderFixtureId = new Map(fixtureRows.filter((fixture: any) => fixture.provider_fixture_id)
      .map((fixture: any) => [String(fixture.provider_fixture_id), fixture]));

    for (const league of selectedLeagues) {
      try {
        const response = await fetch(API_ROOT + "/leagues/" + encodeURIComponent(league) + "/results/", {
          headers: { Authorization: "Bearer " + apiKey, Accept: "application/json" },
        });
        if (!response.ok) {
          failures.push({ league, status: response.status });
          continue;
        }

        const resultRows = rows(await response.json());
        providerRowsByLeague.set(league, resultRows);
        leaguesFetched++;
        const localFixtures = fixtureRows.filter((fixture: any) => fixture.league_code === league);

        for (const result of resultRows) {
          const resultSlug = typeof result.slug === "string" ? result.slug :
            typeof result.match_slug === "string" ? result.match_slug : null;
          const rawProviderId = result.id ?? result.fixture_id ?? result.match_id ?? result.provider_fixture_id;
          const resultProviderId = rawProviderId == null ? null : String(rawProviderId);
          // Exact provider identity wins over date/team metadata, including rescheduled fixtures.
          const providerIdFixture = resultProviderId ? byProviderFixtureId.get(resultProviderId) : null;
          const slugFixture = resultSlug ? bySlug.get(resultSlug) : null;
          const identityFixture = providerIdFixture ?? slugFixture ?? null;
          const date = matchDate(result) ?? identityFixture?.match_date ?? null;
          if (!identityFixture && (!date || !allowedDates.has(date))) continue;
          const homeName = result.homeTeam ?? result.home_team ?? result.home ?? "";
          const awayName = result.awayTeam ?? result.away_team ?? result.away ?? "";
          const home = normalize(homeName);
          const away = normalize(awayName);
          let candidates = identityFixture ? [identityFixture] : [];
          if (!identityFixture && home && away && date) {
            candidates = localFixtures.filter((fixture: any) =>
              fixture.match_date === date &&
              normalize(fixture.home_team) === home &&
              normalize(fixture.away_team) === away
            );
          }

          if (candidates.length === 0) {
            unmatched++;
            if (diagnostics.length < 20) diagnostics.push({
              type: "unmatched", league, date, home: homeName, away: awayName,
            });
            continue;
          }
          if (candidates.length !== 1) {
            ambiguous++;
            if (diagnostics.length < 20) diagnostics.push({
              type: "ambiguous", league, date, home: homeName, away: awayName,
            });
            continue;
          }

          const score = goals(result);
          if (!score) {
            missingScores++;
            if (diagnostics.length < 20) diagnostics.push({
              type: "missing-score", league, date, keys: Object.keys(result),
              score: result.score ?? null, result: result.result ?? null,
            });
            continue;
          }

          const fixture = candidates[0];
          if (fixture.result_status === "finished" &&
              fixture.home_score === score[0] && fixture.away_score === score[1]) {
            alreadyCurrent++;
            continue;
          }

          const { error: updateError } = await db.from("football_charts_matches").update({
            status: "finished", home_score: score[0], away_score: score[1],
            result_status: "finished", result_fetched_at: now.toISOString(),
            result_payload: result, updated_at: now.toISOString(),
          }).eq("slug", fixture.slug);
          if (updateError) throw updateError;

          fixture.result_status = "finished";
          fixture.home_score = score[0];
          fixture.away_score = score[1];
          updated++;
          if (overdueSlugSet.has(fixture.slug)) backlogResultsUpdated++;
        }
      } catch (error) {
        failures.push({ league, reason: String(error).slice(0, 180) });
      }
    }

    // Persist fixture-level evidence for the admin monitor. Partial-name candidates are diagnostic only.
    const diagnosticRows = backlogRows.filter((fixture: any) =>
      fixture.result_status !== "finished" || fixture.home_score === null || fixture.away_score === null
    ).map((fixture: any) => {
      const league = fixture.league_code;
      const providerRows = league ? (providerRowsByLeague.get(league) || []) : [];
      const failed = failures.some((x: any) => x.league === league);
      const candidates = providerRows.filter((row: any) => matchDate(row) === fixture.match_date);
      const slugCandidatesAnyDate = providerRows.filter((row: any) =>
        (row.slug ?? row.match_slug ?? "") === fixture.slug ||
        String(row.id ?? row.fixture_id ?? row.match_id ?? row.provider_fixture_id ?? "") === String(fixture.provider_fixture_id ?? "")
      );
      const exactCandidatesAnyDate = providerRows.filter((row: any) =>
        normalize(row.homeTeam ?? row.home_team ?? row.home ?? "") === normalize(fixture.home_team) &&
        normalize(row.awayTeam ?? row.away_team ?? row.away ?? "") === normalize(fixture.away_team)
      );
      const partialCandidatesAnyDate = providerRows.filter((row: any) => {
        const home = normalize(row.homeTeam ?? row.home_team ?? row.home ?? "");
        const away = normalize(row.awayTeam ?? row.away_team ?? row.away ?? "");
        const localHome = normalize(fixture.home_team), localAway = normalize(fixture.away_team);
        return home && away && (home.includes(localHome) || localHome.includes(home)) &&
          (away.includes(localAway) || localAway.includes(away));
      });
      const slugCandidates = slugCandidatesAnyDate.filter((row: any) => matchDate(row) === fixture.match_date);
      const exactCandidates = exactCandidatesAnyDate.filter((row: any) => matchDate(row) === fixture.match_date);
      const diagnosticCandidates = [...new Set([
        ...slugCandidatesAnyDate, ...exactCandidatesAnyDate, ...partialCandidatesAnyDate, ...candidates,
      ])].slice(0, 8);
      let reason = "no_provider_result_for_fixture_date";
      if (!league) reason = "missing_league_code";
      else if (failed) reason = "provider_request_failed";
      else if (slugCandidatesAnyDate.length > 1 || exactCandidatesAnyDate.length > 1) reason = "ambiguous_exact_match";
      else if (slugCandidatesAnyDate.length === 1 && matchDate(slugCandidatesAnyDate[0]) !== fixture.match_date) reason = "exact_slug_date_mismatch";
      else if (exactCandidatesAnyDate.length === 1 && matchDate(exactCandidatesAnyDate[0]) !== fixture.match_date) reason = "exact_teams_date_mismatch";
      else if (slugCandidates.length === 1 && !goals(slugCandidates[0])) reason = "exact_slug_missing_score";
      else if (exactCandidates.length === 1 && !goals(exactCandidates[0])) reason = "exact_team_match_missing_score";
      else if (exactCandidates.length === 1 || slugCandidates.length === 1) reason = "exact_match_not_saved";
      else if (partialCandidatesAnyDate.length) reason = "possible_team_name_variant";
      return {
        fixture_slug: fixture.slug, league_code: league, match_date: fixture.match_date,
        home_team: fixture.home_team, away_team: fixture.away_team, reason,
        provider_candidates: [{
          diagnostic_summary: true,
          provider_result_count: providerRows.length,
          same_date_result_count: candidates.length,
          exact_slug_count: slugCandidatesAnyDate.length,
          exact_teams_count: exactCandidatesAnyDate.length,
          partial_team_count: partialCandidatesAnyDate.length,
        }, ...diagnosticCandidates.map((row: any) => ({
          date: matchDate(row), same_date: matchDate(row) === fixture.match_date,
          home: row.homeTeam ?? row.home_team ?? row.home ?? null,
          away: row.awayTeam ?? row.away_team ?? row.away ?? null,
          slug: row.slug ?? row.match_slug ?? null, score: goals(row),
          exact_teams: exactCandidatesAnyDate.includes(row),
          exact_slug: slugCandidatesAnyDate.includes(row),
        }))],
        checked_at: now.toISOString(),
      };
    });
    if (diagnosticRows.length) {
      const { error: diagnosticError } = await db.from("football_charts_result_diagnostics")
        .upsert(diagnosticRows, { onConflict: "fixture_slug" });
      if (diagnosticError) throw diagnosticError;
    }

    return json({
      ok: failures.length === 0,
      dateFrom, dateTo,
      fixturesInWindow: fixtureRows.length,
      overduePickRows: (overduePicks || []).length,
      overdueFixturesFound: backlogRows.length,
      unresolvedBacklogFixtures: unresolvedBacklogRows.length,
      backlogResultsUpdated,
      fixturesWithLeague: fixtureRows.length - missingLeagueFixtures,
      leaguesTargeted: selectedLeagues.length,
      priorityLeaguesTargeted: Math.min(priorityLeagues.length, MAX_RESULT_REQUESTS_PER_RUN),
      archiveLeaguesTargeted: Math.max(0, selectedLeagues.length - Math.min(priorityLeagues.length, MAX_RESULT_REQUESTS_PER_RUN)),
      requestLimit: MAX_RESULT_REQUESTS_PER_RUN,
      leaguesFetched,
      providerRequestsReserved: selectedLeagues.length,
      resultsUpdated: updated,
      alreadyCurrent,
      unmatched,
      ambiguous,
      missingScores,
      missingLeagueFixtures,
      diagnostics,
      failures: failures.slice(0, 20),
      source: "Football Charts results endpoint; recent archive fixtures and older fixtures linked to overdue pending picks are checked.",
      settlement: "The existing settle-daily-picks job grades matched picks and accumulators from stored final scores; no additional provider requests are needed.",
      finishedAt: new Date().toISOString(),
    }, failures.length ? 207 : 200);
  } catch (error) {
    console.error("football-charts-results-sync failed:", String(error).slice(0, 300));
    return json({ ok: false, error: String(error).slice(0, 500) }, 500);
  }
});
