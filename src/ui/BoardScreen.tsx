"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { withBasePath } from "@/basePath";
import { getFaculties, getLeaderboard, toggleEndorse } from "@/ui/api";
import { emptyKind, filterRows, hasFilters, normalizeQuery, splitPodium, standing } from "@/ui/board";
import { BoardTable } from "@/ui/BoardTable";
import { Frame } from "@/ui/Frame";
import { EmptyState, ScoreGuide, StandingCallout } from "@/ui/guide";
import { Notice } from "@/ui/Notice";
import { Podium } from "@/ui/Podium";
import { boardHref, PERIODS } from "@/ui/query";
import type { FacultyCatalog, LeaderboardResponse } from "@/ui/types";
import { useViewer } from "@/ui/viewer";

function withCurrent(options: { slug: string; name: string }[], current: string) {
  if (!current || options.some((item) => item.slug === current)) return options;
  return [...options, { slug: current, name: current }];
}

export function BoardTitle() {
  return (
    <>
      <div className="title-row">
        <h1 className="sheet-title">Western Git Rank</h1>
        <img className="mustang" src={withBasePath("/mustang.png")} width={144} height={56} alt="western mustangs" />
      </div>
      <p className="lede">
        Western student GitHub rankings, scored by stars, merged PRs, commits, endorsements, and elo.
      </p>
    </>
  );
}

export function countLine(shown: number, total: number, query: string, periodLabel: string): string {
  const noun = total === 1 ? "student" : "students";
  if (normalizeQuery(query)) return `${shown} of ${total} ${noun} match, ${periodLabel}`;
  return `${total} ${noun}, ${periodLabel}`;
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
  const [catalog, setCatalog] = useState<FacultyCatalog | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [catalogError, setCatalogError] = useState<unknown>(null);
  const [pendingLogin, setPendingLogin] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let cancel = false;
    setBoard(null);
    setError(null);
    getLeaderboard(periodRaw, faculty || null, program || null)
      .then((next) => {
        if (!cancel) setBoard(next);
      })
      .catch((caught: unknown) => {
        if (!cancel) {
          setBoard(null);
          setError(caught);
        }
      });
    return () => {
      cancel = true;
    };
  }, [periodRaw, faculty, program]);

  useEffect(() => {
    let cancel = false;
    getFaculties()
      .then((next) => {
        if (!cancel) setCatalog(next);
      })
      .catch((caught: unknown) => {
        if (!cancel) setCatalogError(caught);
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
  const periodLabel = PERIODS.find((item) => item.id === period)?.label ?? period;
  const empty = rows ? emptyKind({ rows: rows.length, shown: shown.length, filtered, query }) : "none";

  function go(next: { period: string; faculty: string; program: string }) {
    router.replace(boardHref(next), { scroll: false });
  }

  async function onEndorse(login: string) {
    setPendingLogin(login);
    setError(null);
    try {
      await toggleEndorse(login);
      const next = await getLeaderboard(periodRaw, faculty || null, program || null);
      setBoard(next);
    } catch (caught) {
      setError(caught);
    } finally {
      setPendingLogin(null);
    }
  }

  return (
    <Frame current="board">
      <div className="sheet-head">
        <BoardTitle />
      </div>
      <div className="sheet-body">
        <StandingCallout standing={standing(viewer, rows, filtered)} />
        <div className="filters">
          <span className="filter-label" id="period-label">
            period
          </span>
          <nav className="nav" aria-labelledby="period-label">
            {PERIODS.map((item, index) => (
              <span className="item" key={item.id}>
                <a
                  href={withBasePath(boardHref({ period: item.id, faculty, program }))}
                  aria-current={period === item.id ? "page" : undefined}
                  onClick={(event) => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
                    event.preventDefault();
                    go({ period: item.id, faculty, program });
                  }}
                >
                  {item.label}
                </a>
                {index < PERIODS.length - 1 ? (
                  <span className="sep" aria-hidden="true">
                    /
                  </span>
                ) : null}
              </span>
            ))}
          </nav>
          <span className="filter-label" id="faculty-label">
            faculty
          </span>
          <div className="picks" role="group" aria-labelledby="faculty-label">
            <select
              aria-label="faculty"
              value={faculty}
              onChange={(event) => go({ period, faculty: event.target.value, program: "" })}
            >
              <option value="">all faculties</option>
              {withCurrent(catalog?.faculties ?? [], faculty).map((item) => (
                <option key={item.slug} value={item.slug}>
                  {item.name}
                </option>
              ))}
            </select>
            <select
              aria-label="program"
              value={program}
              disabled={!faculty && !program}
              title={!faculty && !program ? "Pick a faculty first." : undefined}
              onChange={(event) => go({ period, faculty, program: event.target.value })}
            >
              <option value="">all programs</option>
              {programs.map((item) => (
                <option key={item.slug} value={item.slug}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
          <label className="find">
            <span className="sr">find a student by name or github handle</span>
            <input
              type="search"
              value={query}
              placeholder="search name or github handle"
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {catalogError ? <Notice error={catalogError} /> : null}
        </div>
        <ScoreGuide />
        {rows ? (
          <>
            {rows.length > 0 ? <p className="count">{countLine(shown.length, rows.length, query, periodLabel)}</p> : null}
            <Podium
              rows={split.podium}
              myLogin={me?.login ?? null}
              canEndorse={Boolean(me?.verified)}
              pendingLogin={pendingLogin}
              onEndorse={(login) => void onEndorse(login)}
            />
            {split.rest.length > 0 ? (
              <BoardTable
                rows={split.rest}
                myLogin={me?.login ?? null}
                canEndorse={Boolean(me?.verified)}
                pendingLogin={pendingLogin}
                onEndorse={(login) => void onEndorse(login)}
              />
            ) : null}
            <EmptyState kind={empty} query={query} />
          </>
        ) : error ? null : (
          <p className="note" role="status" aria-busy="true">
            Loading the board…
          </p>
        )}
        <Notice error={error} />
      </div>
    </Frame>
  );
}
