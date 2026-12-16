import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const TZ = "Africa/Nairobi";
const MAX_PICKS_PER_MARKET = 5;
const MARKET_ORDER = ["straight-wins", "btts", "over-2.5", "under-2.5", "over-1.5", "under-1.5", "over-3.5", "under-3.5"];
const MAX_FEED_AGE_HOURS = 36;
const MAX_MODEL_AGE_HOURS = 72;
const MAX_DATA_AGE_DAYS = 4;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function object(value: unknown): Record<string, any> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, any>;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch { return {}; }
  }
  return {};
}

function eatDate(value: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(value);
}

function eatDayEnd(now: Date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now).filter((p) => p.type !== "literal").map((p) => [p.type, p.value]));
  const startUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) - 3 * 60 * 60 * 1000;
  return new Date(startUtc + 24 * 60 * 60 * 1000);
}

function ageHours(value: string | null | undefined, now: Date) {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? Math.max(0, (now.getTime() - ms) / 3600000) : null;
}

function ageDays(value: string | null | undefined, today: string) {
  if (!value) return null;
  const ms = Date.parse(value + "T00:00:00Z");
  const todayMs = Date.parse(today + "T00:00:00Z");
  return Number.isFinite(ms) ? Math.floor((todayMs - ms) / 86400000) : null;
}

function probability(model: Record<string, any>, key: string): number | null {
  const calibrated = object(model.calibrated);
  const raw = object(model.raw);
  const value = calibrated[key] ?? raw[key];
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : null;
}

function marketCategory(selection: string, market: string) {
  if (market === "1X2") return "straight-wins";
  if (market === "BTTS" || selection === "YES" || selection === "NO") return "btts";
  return selection.toLowerCase().replace("_", "-").replace("_", ".");
}

function buildCandidates(row: any, now: Date) {
  const allModels = object(row.model_predictions);
  const selectedName = String(row.selected_model || "");
  const model = object(allModels[selectedName]);
  if (!selectedName || !Object.keys(model).length) return { picks: [], reason: "missing_selected_model" };

  const gates = object(model.gates);
  const dataStatus = object(model.data_status);
  if (row.model_ready !== true || row.model_stale !== false || gates.probabilities !== true || dataStatus.stale !== false) {
    return { picks: [], reason: "model_gate_failed" };
  }

  const computedAt = row.model_computed_at || model.computed_at;
  const computedAge = ageHours(computedAt, now);
  const through = row.model_data_through || model.data_through;
  const throughAge = ageDays(through, eatDate(now));
  if (computedAge === null || computedAge > MAX_MODEL_AGE_HOURS || throughAge === null || throughAge > MAX_DATA_AGE_DAYS) {
    return { picks: [], reason: "model_data_stale" };
  }

  const home = probability(model, "home");
  const away = probability(model, "away");
  const bttsYes = probability(model, "btts_yes");
  if (home === null || away === null || home + away > 1.005 || bttsYes === null) {
    return { picks: [], reason: "incomplete_probabilities" };
  }

  const rawMarkets: Array<{ market: string; selection: string; label: string; p: number | null }> = [
    { market: "1X2", selection: "HOME", label: "Home win", p: home },
    { market: "1X2", selection: "DRAW", label: "Draw", p: Math.max(0, 1 - home - away) },
    { market: "1X2", selection: "AWAY", label: "Away win", p: away },
    { market: "GOALS", selection: "OVER_1_5", label: "Over 1.5 goals", p: probability(model, "over_1.5") },
    { market: "GOALS", selection: "UNDER_1_5", label: "Under 1.5 goals", p: probability(model, "over_1.5") === null ? null : 1 - probability(model, "over_1.5")! },
    { market: "GOALS", selection: "OVER_2_5", label: "Over 2.5 goals", p: probability(model, "over_2.5") },
    { market: "GOALS", selection: "UNDER_2_5", label: "Under 2.5 goals", p: probability(model, "over_2.5") === null ? null : 1 - probability(model, "over_2.5")! },
    { market: "GOALS", selection: "OVER_3_5", label: "Over 3.5 goals", p: probability(model, "over_3.5") },
    { market: "GOALS", selection: "UNDER_3_5", label: "Under 3.5 goals", p: probability(model, "over_3.5") === null ? null : 1 - probability(model, "over_3.5")! },
    { market: "BTTS", selection: "YES", label: "Both teams to score — Yes", p: bttsYes },
    { market: "BTTS", selection: "NO", label: "Both teams to score — No", p: 1 - bttsYes },
  ];

  const secondaryName = selectedName === "dc_v2" ? "dc_base" : "dc_v2";
  const secondary = object(allModels[secondaryName]);
  const candidates = rawMarkets.filter((m) => m.p !== null).map((m) => {
    const secondaryP = Object.keys(secondary).length
      ? (m.selection === "HOME" ? probability(secondary, "home")
        : m.selection === "AWAY" ? probability(secondary, "away")
        : m.selection === "DRAW" ? (() => {
          const sh = probability(secondary, "home"); const sa = probability(secondary, "away");
          return sh === null || sa === null || sh + sa > 1.005 ? null : Math.max(0, 1 - sh - sa);
        })()
        : m.selection === "YES" ? probability(secondary, "btts_yes")
        : m.selection === "NO" ? (probability(secondary, "btts_yes") === null ? null : 1 - probability(secondary, "btts_yes")!)
        : (() => {
          const key = m.selection.replace(/^OVER_/, "over_").replace(/^UNDER_/, "over_").replace(/_(\d)_(\d)$/, "_$1.$2");
          const overP = probability(secondary, key);
          return overP === null ? null : m.selection.startsWith("UNDER_") ? 1 - overP : overP;
        })())
      : null;
    const agreement = secondaryP === null ? null : Math.abs(m.p! - secondaryP);
    const effective = object(model.effective_matches);
    const sampleSize = Math.min(Number(effective.home) || 0, Number(effective.away) || 0);
    const agreementBonus = agreement !== null && agreement <= 0.08 ? 2 : 0;
    const sampleBonus = Math.min(2, sampleSize / 30);
    const freshnessBonus = Math.max(0, 1 - (computedAge / MAX_MODEL_AGE_HOURS));
    const qualityScore = m.p! * 100 + agreementBonus + sampleBonus + freshnessBonus;
    return {
      slug: row.slug,
      match_date: row.match_date,
      kickoff_at: row.kickoff_at,
      league: row.league_name || row.league_code || "Football",
      country: row.country || "",
      home_team: row.home_team,
      away_team: row.away_team,
      market: m.market,
      selection: m.selection,
      label: m.label,
      category: marketCategory(m.selection, m.market),
      probability: m.p,
      confidence: Math.round(m.p! * 100),
      model: selectedName,
      model_version: model.model || selectedName,
      model_computed_at: computedAt,
      model_data_through: through,
      agreement_delta: agreement,
      quality_score: Number(qualityScore.toFixed(3)),
      provider_url: row.provider_url || null,
    };
  });
  return { picks: candidates, reason: null };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return json({ ok: false, error: "Server configuration incomplete." }, 503);

  try {
    const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const cronSecret = req.headers.get("x-cron-secret");
    let canPublishSnapshot = false;
    if (cronSecret) {
      const { data: authorized, error: authError } = await supabase.rpc("verify_vorscore_cron_secret", { candidate: cronSecret });
      if (authError || authorized !== true) return json({ ok: false, error: "Unauthorized." }, 401);
      canPublishSnapshot = true;
    }
    const now = new Date();
    const today = eatDate(now);
    const end = eatDayEnd(now);
    const nowIso = now.toISOString();

    const [fixtureResult, feedResult] = await Promise.all([
      supabase.from("football_charts_matches")
        .select("slug,match_date,kickoff_at,status,league_code,country,league_name,home_team,away_team,provider_url,model_predictions,selected_model,model_computed_at,model_data_through,model_stale,model_ready,fetched_at")
        .gte("kickoff_at", nowIso)
        .lt("kickoff_at", end.toISOString())
        .in("status", ["scheduled", "upcoming"])
        .order("kickoff_at", { ascending: true })
        .limit(1000),
      supabase.from("football_charts_matches")
        .select("fetched_at")
        .order("fetched_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    if (fixtureResult.error) throw fixtureResult.error;
    if (feedResult.error) throw feedResult.error;

    const rows = fixtureResult.data || [];
    const latestFetched = feedResult.data?.fetched_at || null;
    const feedAge = ageHours(latestFetched, now);
    const feedStale = feedAge === null || feedAge > MAX_FEED_AGE_HOURS;

    let ready = 0;
    let staleRejected = 0;
    let gateRejected = 0;
    let candidates: any[] = [];

    if (!feedStale) {
      for (const row of rows) {
        if (row.model_ready === true) ready++;
        const result = buildCandidates(row, now);
        if (result.reason === "model_data_stale") staleRejected++;
        else if (result.reason) gateRejected++;
        candidates.push(...result.picks);
      }
    }

    candidates.sort((a, b) => b.probability - a.probability || b.quality_score - a.quality_score);
    const bestPerMatchMarket = new Map<string, any>();
    for (const candidate of candidates) {
      const key = candidate.slug + "::" + candidate.category;
      if (!bestPerMatchMarket.has(key)) bestPerMatchMarket.set(key, candidate);
    }
    const ranked = [...bestPerMatchMarket.values()].sort((a, b) =>
      MARKET_ORDER.indexOf(a.category) - MARKET_ORDER.indexOf(b.category) ||
      b.probability - a.probability || b.quality_score - a.quality_score
    );
    const selectedNow: any[] = [];
    for (const marketKey of MARKET_ORDER) {
      selectedNow.push(...ranked.filter((p) => p.category === marketKey).slice(0, MAX_PICKS_PER_MARKET));
    }

    const snapshots = selectedNow.map((p) => ({
        prediction_date: today,
        fixture_slug: p.slug,
        match_date: p.match_date,
        kickoff_at: p.kickoff_at,
        league: p.league,
        country: p.country,
        home_team: p.home_team,
        away_team: p.away_team,
        market_key: p.category,
        market: p.market,
        selection: p.selection,
        label: p.label,
        probability: p.probability,
        confidence: p.confidence,
        model: p.model,
        model_version: p.model_version,
        model_computed_at: p.model_computed_at,
        model_data_through: p.model_data_through,
        quality_score: p.quality_score,
        provider_url: p.provider_url,
    }));
    if (canPublishSnapshot && snapshots.length) {
      const { error: saveError } = await supabase.rpc("publish_daily_prediction_picks", {
        p_prediction_date: today,
        p_picks: snapshots,
      });
      if (saveError) throw saveError;
    }

    const { data: savedRows, error: savedError } = await supabase.from("daily_prediction_picks")
      .select("*").eq("prediction_date", today)
      .order("probability", { ascending: false });
    if (savedError) throw savedError;

    const rowsToDisplay = (savedRows && savedRows.length) ? savedRows : snapshots;
    const saved = rowsToDisplay.map((r: any) => ({
      id: r.id ?? null,
      slug: r.fixture_slug,
      match_date: r.match_date,
      kickoff_at: r.kickoff_at,
      league: r.league,
      country: r.country,
      home_team: r.home_team,
      away_team: r.away_team,
      market: r.market,
      selection: r.selection,
      label: r.label,
      category: r.market_key,
      probability: Number(r.probability),
      confidence: r.confidence,
      model: r.model,
      model_version: r.model_version,
      model_computed_at: r.model_computed_at,
      model_data_through: r.model_data_through,
      quality_score: Number(r.quality_score || 0),
      provider_url: r.provider_url,
      result_status: r.result_status || "pending",
      final_home_score: r.final_home_score ?? null,
      final_away_score: r.final_away_score ?? null,
    }));
    const selected = feedStale ? [] : saved.filter((p: any) => {
      const computedAge = ageHours(p.model_computed_at, now);
      const throughAge = ageDays(p.model_data_through, today);
      return computedAge !== null && computedAge <= MAX_MODEL_AGE_HOURS
        && throughAge !== null && throughAge >= 0 && throughAge <= MAX_DATA_AGE_DAYS;
    });
    const groups = MARKET_ORDER.map((id) => ({
      id,
      label: id === "straight-wins" ? "Straight wins · 1X2"
        : id === "btts" ? "Both teams to score"
        : id.replace("-", " ").replace(/\b\w/g, (c) => c.toUpperCase()).replace("2 5", "2.5").replace("1 5", "1.5").replace("3 5", "3.5"),
      picks: selected.filter((p: any) => p.category === id),
    })).filter((g) => g.picks.length > 0);
    const modelAges = selected.map((p: any) => ageHours(p.model_computed_at, now)).filter((v: number | null): v is number => v !== null);
    const dataThroughDates = selected.map((p: any) => p.model_data_through).filter((v: any): v is string => typeof v === "string").sort();
    const storedModelAges = saved.map((p: any) => ageHours(p.model_computed_at, now)).filter((v: number | null): v is number => v !== null);
    const storedDataThroughDates = saved.map((p: any) => p.model_data_through).filter((v: any): v is string => typeof v === "string").sort();
    const filteredStaleSnapshotPicks = saved.length - selected.length;

    return json({
      ok: true,
      date: today,
      rules: {
        minimum_confidence: null,
        maximum_picks_per_market: MAX_PICKS_PER_MARKET,
        one_pick_per_match_per_market: true,
        all_competitions: true,
      },
      feed: {
        latest_import: latestFetched,
        age_hours: feedAge === null ? null : Number(feedAge.toFixed(1)),
        stale: feedStale,
        max_age_hours: MAX_FEED_AGE_HOURS,
      },
      model_freshness: {
        oldest_model_age_hours: modelAges.length ? Number(Math.max(...modelAges).toFixed(1)) : null,
        newest_model_age_hours: modelAges.length ? Number(Math.min(...modelAges).toFixed(1)) : null,
        oldest_data_through: dataThroughDates[0] || null,
        newest_data_through: dataThroughDates[dataThroughDates.length - 1] || null,
        max_model_age_hours: MAX_MODEL_AGE_HOURS,
        max_data_age_days: MAX_DATA_AGE_DAYS,
      },
      stored_model_freshness: {
        oldest_model_age_hours: storedModelAges.length ? Number(Math.max(...storedModelAges).toFixed(1)) : null,
        oldest_data_through: storedDataThroughDates[0] || null,
        newest_data_through: storedDataThroughDates[storedDataThroughDates.length - 1] || null,
      },
      stats: {
        fixtures_today: rows.length,
        model_ready: ready,
        eligible_market_candidates: candidates.length,
        selected: selected.length,
        stored_snapshot_picks: saved.length,
        filtered_stale_snapshot_picks: filteredStaleSnapshotPicks,
        markets_published: groups.length,
        rejected_stale_models: staleRejected,
        rejected_quality_or_missing_data: gateRejected,
      },
      message: feedStale && selected.length === 0
        ? "No picks shown: the Football-Charts feed is stale. No predictions are fabricated."
        : selected.length === 0 && saved.length > 0
          ? "No picks shown: the saved snapshot is outside the model freshness limits."
          : selected.length === 0
            ? "No valid model-backed selections are available for today's board."
            : filteredStaleSnapshotPicks > 0
              ? "Only selections within the model freshness limits are shown; older snapshot entries are withheld."
              : "Top five available selections per market, ranked by model probability. No minimum confidence cutoff and no forced quota.",
      groups,
      picks: selected,
      snapshot_mode: canPublishSnapshot ? "scheduled_publish" : "public_read_only",
      snapshot_persisted: Boolean(savedRows && savedRows.length),
    });
  } catch (error) {
    console.error("daily-picks failed:", error instanceof Error ? error.stack : JSON.stringify(error));
    return json({ ok: false, error: "Could not calculate today's qualifying picks." }, 500);
  }
});
