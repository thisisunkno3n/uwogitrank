"use client";

import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { withBasePath } from "@/basePath";
import { getFaculties, getLeaderboard, toggleEndorse } from "@/ui/api";
import { emptyKind, filterRows, hasFilters, normalizeQuery, splitPodium, standing } from "@/ui/board";
import { BoardTable } from "@/ui/BoardTable";
import { plural } from "@/ui/format";
import { Frame } from "@/ui/Frame";
import { EmptyState, StandingCallout } from "@/ui/guide";
import { ChevronIcon, SearchIcon } from "@/ui/icons";
import { Notice } from "@/ui/Notice";
import { Podium } from "@/ui/Podium";
import { facultyShort } from "@/ui/programs";
import { boardHref, PERIODS } from "@/ui/query";
import type { FacultyCatalog, LeaderboardResponse, NamedSlug } from "@/ui/types";
import { useViewer } from "@/ui/viewer";

function withCurrent<T extends NamedSlug>(options: readonly T[], current: string): NamedSlug[] {
  if (!current || options.some((item) => item.slug === current)) return [...options];
  return [...options, { slug: current, name: current }];
}

export function countLine(shown: number, total: number, query: string, periodLabel: string): string {
  if (normalizeQuery(query)) return `${shown} of ${plural(total, "student")} match, ${periodLabel.toLowerCase()}`;
  return `${plural(total, "student")}, ${periodLabel.toLowerCase()}`;
}

export function BoardLoading() {
  return (
    <div className="card board-card" role="status" aria-busy="true">
      <span className="sr">Loading the leaderboard</span>
      {Array.from({ length: 6 }, (_, index) => (
        <span key={index} className="skeleton-row" aria-hidden="true">
          <i className="skeleton skeleton-dot" />
          <i className="skeleton" style={{ width: `${34 - index * 3}%` }} />
          <i className="skeleton skeleton-end" />
        </span>
      ))}
    </div>
  );
}

export function BoardHead() {
  return (
    <div className="page-head">
      <h1>Leaderboard</h1>
      <p>Western student GitHub rankings, scored by stars, merged PRs, commits, endorsements, and ELO.</p>
    </div>
  );
}

export function BoardScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const viewer = useViewer();
  const periodRaw = params.get("period");
  const faculty = params.get("faculty") ?? "";
  const program = params.get("program") ?? "";
  const period = periodRaw && periodRaw.length > 0 ? periodRaw : "all";

  const [board, setBoard] = useState<LeaderboardResponse | null>(null);
  const [stale, setStale] = useState(true);
  const [catalog, setCatalog] = useState<FacultyCatalog | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [pendingLogin, setPendingLogin] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancel = false;
    setStale(true);
    setError(null);
    getLeaderboard(periodRaw, faculty || null, program || null)
      .then((next) => {
        if (cancel) return;
        setBoard(next);
        setStale(false);
      })
      .catch((caught: unknown) => {
        if (cancel) return;
        setBoard(null);
        setError(caught);
      });
    return () => {
      cancel = true;
    };
  }, [periodRaw, faculty, program, reload]);

  useEffect(() => {
    let cancel = false;
    getFaculties()
      .then((next) => {
        if (!cancel) setCatalog(next);
      })
      .catch(() => {
        /* The board still works. Only the faculty pills are missing. */
      });
    return () => {
      cancel = true;
    };
  }, []);

  const facultyInfo = catalog?.faculties.find((item) => item.slug === faculty) ?? null;
  const programs = withCurrent(facultyInfo?.programs ?? [], program);
  const filtered = hasFilters({ period, faculty, program });
  const rows = board?.rows ?? null;
  const shown = rows ? filterRows(rows, query) : [];
  const split = splitPodium(rows ?? [], query);
  const me = viewer.state === "signedIn" ? viewer.me : null;
  const canEndorse = Boolean(me?.onboarding?.completed);
  const periodLabel = PERIODS.find((item) => item.id === period)?.label ?? period;
  const empty = rows ? emptyKind({ rows: rows.length, shown: shown.length, filtered, query }) : "none";

  async function onEndorse(login: string) {
    setPendingLogin(login);
    setError(null);
    try {
      await toggleEndorse(login);
      setBoard(await getLeaderboard(periodRaw, faculty || null, program || null));
    } catch (caught) {
      setError(caught);
    } finally {
      setPendingLogin(null);
    }
  }

  function pill(input: { key: string; label: ReactNode; title?: string; active: boolean; href: string }) {
    return (
      <a
        key={input.key}
        className="pill"
        href={withBasePath(input.href)}
        title={input.title}
        aria-current={input.active ? "true" : undefined}
        onClick={(event: MouseEvent) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          router.replace(input.href, { scroll: false });
        }}
      >
        {input.label}
      </a>
    );
  }

  return (
    <Frame current="leaderboard">
      <BoardHead />
      <StandingCallout standing={stale ? null : standing(viewer, rows, filtered)} />
      <div className="filters">
        <div className="filter" role="group" aria-labelledby="period-label">
          <span className="filter-label" id="period-label">
            Period
          </span>
          <div className="pills">
            {PERIODS.map((item) =>
              pill({ key: item.id, label: item.label, active: period === item.id, href: boardHref({ period: item.id, faculty, program }) }),
            )}
          </div>
        </div>
        <div className="filter" role="group" aria-labelledby="faculty-label">
          <span className="filter-label" id="faculty-label">
            Faculty
          </span>
          <div className="pills">
            {pill({ key: "all", label: "All", active: faculty === "", href: boardHref({ period, faculty: "", program: "" }) })}
            {withCurrent(catalog?.faculties ?? [], faculty).map((item) =>
              pill({
                key: item.slug,
                label: facultyShort(item),
                title: item.name,
                active: faculty === item.slug,
                href: boardHref({ period, faculty: item.slug, program: "" }),
              }),
            )}
          </div>
        </div>
        <div className="filter-row">
          <label className="search">
            <span className="sr">Search by name or GitHub handle</span>
            <SearchIcon />
            <input type="search" value={query} placeholder="Search name or @handle" onChange={(event) => setQuery(event.target.value)} />
          </label>
          {faculty || program ? (
            <label className="select">
              <span className="sr">Program</span>
              <select
                value={program}
                onChange={(event) => router.replace(boardHref({ period, faculty, program: event.target.value }), { scroll: false })}
              >
                <option value="">All programs</option>
                {programs.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.name}
                  </option>
                ))}
              </select>
              <ChevronIcon size={16} />
            </label>
          ) : null}
          {rows && rows.length > 0 ? (
            <p className="count" aria-live="polite">
              {countLine(shown.length, rows.length, query, periodLabel)}
            </p>
          ) : null}
        </div>
      </div>
      <Notice error={error} />
      {error && !rows ? (
        <p className="form-end">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setReload((value) => value + 1)}>
            Try again
          </button>
        </p>
      ) : null}
      {rows ? (
        <div className="results" data-stale={stale ? "true" : undefined} aria-busy={stale}>
          <Podium
            rows={split.podium}
            myLogin={me?.login ?? null}
            canEndorse={canEndorse}
            pendingLogin={pendingLogin}
            onEndorse={(login) => void onEndorse(login)}
          />
          {split.rest.length > 0 ? (
            <BoardTable
              rows={split.rest}
              myLogin={me?.login ?? null}
              canEndorse={canEndorse}
              pendingLogin={pendingLogin}
              onEndorse={(login) => void onEndorse(login)}
            />
          ) : null}
          <EmptyState kind={empty} query={query} />
        </div>
      ) : error ? null : (
        <BoardLoading />
      )}
    </Frame>
  );
}
