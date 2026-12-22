"use client";

import Link from "next/link";
import { useState } from "react";
import { ApiError } from "@/ui/api";
import { Avatar } from "@/ui/Avatar";
import { sameLogin, withMyEndorsements } from "@/ui/board";
import { EndorseButton } from "@/ui/EndorseButton";
import { dayStamp, formatNum, personName, plural } from "@/ui/format";
import { Frame } from "@/ui/Frame";
import { SCORE_ICONS, ScoreBreakdown } from "@/ui/guide";
import { GitHubIcon, GlobeIcon, LinkedInIcon, XIcon } from "@/ui/icons";
import { Notice } from "@/ui/Notice";
import { endorse, useProfile } from "@/ui/publicData";
import { ShareButton } from "@/ui/ShareButton";
import type { NamedSlug, PublicProfile } from "@/ui/types";
import { useViewer } from "@/ui/viewer";

function Socials({ profile }: { profile: PublicProfile }) {
  const name = personName(profile.contributor);
  const links = [
    { href: profile.contributor.githubUrl, label: "GitHub", Icon: GitHubIcon },
    { href: profile.xUrl, label: "X", Icon: XIcon },
    { href: profile.linkedinUrl, label: "LinkedIn", Icon: LinkedInIcon },
    { href: profile.websiteUrl, label: "Website", Icon: GlobeIcon },
  ];
  return (
    <ul className="socials">
      {links.map(({ href, label, Icon }) =>
        href ? (
          <li key={label}>
            <a className="icon-btn" href={href} target="_blank" rel="noopener noreferrer" aria-label={`${name} on ${label}`} title={label}>
              <Icon size={17} />
            </a>
          </li>
        ) : null,
      )}
    </ul>
  );
}

function Placement({ program, faculty, label }: { program: NamedSlug | null; faculty: NamedSlug | null; label: string }) {
  if (!program && !faculty) return null;
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {program?.name ?? faculty?.name}
        {program && faculty ? <span>{faculty.name}</span> : null}
      </dd>
    </div>
  );
}

export function ProfileCard({
  profile,
  rank,
  mine,
  canEndorse,
  pending,
  onEndorse,
}: {
  profile: PublicProfile;
  rank: { rank: number; total: number } | null;
  mine: boolean;
  canEndorse: boolean;
  pending: boolean;
  onEndorse: () => void;
}) {
  const name = personName(profile.contributor);
  const fetched = dayStamp(profile.stats.fetchedAt);
  const caps = [
    profile.stats.starsCapped ? "Stars" : null,
    profile.stats.mergedPrsCapped ? "Merged PRs" : null,
    profile.stats.commitsCapped ? "Commits" : null,
  ].filter((item): item is string => Boolean(item));
  const stats = [
    { id: "stars", label: "Stars", value: profile.stats.stars },
    { id: "mergedPrs", label: "Merged PRs", value: profile.stats.mergedPrs },
    { id: "commits", label: "Commits", value: profile.stats.commits },
    { id: "elo", label: "ELO", value: profile.elo },
  ] as const;

  return (
    <article className="card profile">
      <header className="profile-head">
        <Avatar contributor={profile.contributor} size={104} />
        <div className="profile-id">
          <h1>{name}</h1>
          <p className="handle">@{profile.contributor.login}</p>
          <Socials profile={profile} />
        </div>
        <div className="profile-rank">
          {rank ? (
            <>
              <span className="rank-big">#{rank.rank}</span>
              <span className="field-hint">of {plural(rank.total, "student")}, all time</span>
            </>
          ) : null}
        </div>
      </header>
      <dl className="placements">
        <Placement label="Program" program={profile.program} faculty={profile.faculty} />
        <Placement label="Second program" program={profile.secondaryProgram ?? null} faculty={profile.secondaryFaculty ?? null} />
      </dl>
      <ul className="stats">
        {stats.map((stat) => {
          const Icon = SCORE_ICONS[stat.id];
          return (
            <li key={stat.id}>
              <span className="stat-label">
                <Icon size={15} />
                {stat.label}
              </span>
              <span className="stat-value">{stat.id === "elo" ? stat.value : formatNum(stat.value)}</span>
            </li>
          );
        })}
      </ul>
      <section aria-labelledby="score-heading">
        <h2 id="score-heading">Score breakdown</h2>
        <ScoreBreakdown breakdown={profile.breakdown} score={profile.score} />
        <p className="field-hint">
          {fetched ? `GitHub numbers fetched ${fetched}.` : "GitHub numbers have not been fetched yet. They refresh once a night."}
          {caps.length > 0 ? ` ${caps.join(", ")} hit a GitHub cap, so the count is short.` : ""}
        </p>
      </section>
      <footer className="profile-acts">
        <EndorseButton
          count={profile.endorse.count}
          endorsed={profile.endorse.endorsedByMe}
          canEndorse={canEndorse}
          mine={mine}
          name={name}
          pending={pending}
          onEndorse={onEndorse}
        />
        <ShareButton url={profile.share.url} name={name} wide />
        {mine ? (
          <Link className="btn btn-dark btn-sm" href="/signed-in">
            Edit profile
          </Link>
        ) : null}
      </footer>
    </article>
  );
}

export function ProfileScreen({ login }: { login: string }) {
  const viewer = useViewer();
  const { profile, rank, error: loadError } = useProfile(login);
  const [endorseError, setEndorseError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);

  async function onEndorse() {
    setPending(true);
    setEndorseError(null);
    try {
      await endorse(login);
    } catch (caught) {
      setEndorseError(caught);
    } finally {
      setPending(false);
    }
  }

  const me = viewer.state === "signedIn" ? viewer.me : null;
  const mine = sameLogin(me?.login, login);
  const missing = loadError instanceof ApiError && loadError.status === 404;
  const error = endorseError ?? loadError;
  const [shown] = profile && !missing ? withMyEndorsements([profile], me) : [];

  return (
    <Frame current={null}>
      <div className="profile-wrap">
        <Link className="back" href="/leaderboard">
          Leaderboard
        </Link>
        {shown ? (
          <ProfileCard
            profile={shown}
            rank={rank}
            mine={mine}
            canEndorse={Boolean(me?.onboarding?.completed)}
            pending={pending}
            onEndorse={() => void onEndorse()}
          />
        ) : missing ? (
          <div className="card empty">
            <h1>@{login} is not on the board</h1>
            <p>Only students who finished joining have a profile here.</p>
          </div>
        ) : error ? null : (
          <div className="card profile" role="status" aria-busy="true">
            <span className="sr">Loading the profile for {login}</span>
            <i className="skeleton" style={{ width: 104, height: 104, borderRadius: "50%" }} />
            <i className="skeleton" style={{ width: "45%", height: 30, marginTop: 24 }} />
            <i className="skeleton" style={{ height: 88, marginTop: 24 }} />
          </div>
        )}
        {missing ? null : <Notice error={error} />}
      </div>
    </Frame>
  );
}
