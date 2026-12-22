import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { withBasePath } from "@/basePath";
import { SetupBanner } from "@/ui/AccountScreen";
import { ApiError } from "@/ui/api";
import type { Viewer } from "@/ui/board";
import { CodeInput } from "@/ui/CodeInput";
import { CONNECT_HREF } from "@/ui/guide";
import {
  deliveryNote,
  digitsOnly,
  emailProblem,
  joinHref,
  readDraft,
  saveDraft,
  startOf,
  stepStatuses,
  type JoinDraft,
} from "@/ui/join";
import { fieldErrors, normalizeSocial, normalizeWebsite, photoPreview, toPatch, validateProfile, valuesFromAccount } from "@/ui/profileForm";
import { choiceFromAccount, choiceFromMatch, otherChoices, programBadge } from "@/ui/programs";
import { ProgressRail } from "@/ui/ProgressRail";
import type { MyAccount } from "@/ui/types";

type Onboarding = NonNullable<MyAccount["onboarding"]>;

const onboarding = (overrides: Partial<Onboarding> = {}): Onboarding => ({
  githubConnected: true,
  emailVerified: true,
  profileComplete: false,
  completed: false,
  nextStep: "profile",
  ...overrides,
});

const account = (overrides: Partial<MyAccount> = {}): MyAccount => ({
  login: "mona",
  displayName: "Mona Lisa",
  githubUrl: "https://github.com/mona",
  verified: true,
  email: "mona@uwo.ca",
  faculty: null,
  facultySlug: null,
  program: null,
  programSlug: null,
  elo: 1200,
  score: 0,
  refreshError: null,
  onboarding: onboarding(),
  ...overrides,
});

const signedIn = (me: MyAccount): Viewer => ({ state: "signedIn", me });
const draft = (overrides: Partial<JoinDraft> = {}): JoinDraft => ({
  email: "mona@uwo.ca",
  savedAt: 1000,
  codeSentAt: null,
  connecting: false,
  ...overrides,
});

const csHba = {
  id: "science:computer-science+ivey:hba",
  label: "Computer Science + HBA",
  facultySlug: "science",
  facultyName: "Science",
  secondaryFacultySlug: "ivey",
  secondaryFacultyName: "Ivey Business School",
  isDualDegree: true,
};

afterEach(() => vi.unstubAllGlobals());

describe("join: email and code", () => {
  it("accepts @uwo.ca and points Ivey students to it", () => {
    expect(emailProblem(" You@UWO.ca ")).toBeNull();
    expect(emailProblem("")).toBe("Enter your @uwo.ca email.");
    expect(emailProblem("me@ivey.ca")).toContain("Ivey students use their @uwo.ca address");
    expect(emailProblem("me@gmail.com")).toContain("Use your @uwo.ca email");
  });

  it("keeps the six digits of a pasted code", () => {
    expect(digitsOnly(" 123 456 ")).toBe("123456");
    expect(digitsOnly("12-34-56-78")).toBe("123456");
  });

  it("uses one real input with one time code autofill", () => {
    const html = renderToStaticMarkup(<CodeInput value="12" onChange={() => undefined} disabled={false} invalid describedBy="why" />);
    expect(html.match(/<input/g)?.length).toBe(1);
    expect(html).toContain('id="join-code"');
    expect(html).toMatch(/autoComplete="one-time-code"/i);
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-describedby="why"');
  });

  it("says honestly whether a code was sent", () => {
    expect(deliveryNote({ delivered: true, reason: "sent" }, "a@uwo.ca")).toEqual({ ok: true, text: "Code sent to a@uwo.ca." });
    expect(deliveryNote({ delivered: false, reason: "provider_unset" }, "a@uwo.ca").ok).toBe(false);
    expect(deliveryNote({ delivered: false, reason: "provider_error" }, "a@uwo.ca").text).toContain("could not be sent");
  });
});

describe("join: where it opens", () => {
  it("starts new students at the email, and remembers one already entered", () => {
    expect(startOf({ state: "signedOut" }, null, null).step).toBe(1);
    expect(startOf({ state: "signedOut" }, draft(), null).step).toBe(2);
    expect(startOf({ state: "signedOut" }, draft(), "email").step).toBe(1);
  });

  it("asks for a code when GitHub did not prove the email", () => {
    expect(startOf(signedIn(account({ verified: false })), draft({ connecting: true }), null)).toEqual({
      step: 2,
      finished: false,
      autoAdvance: false,
    });
  });

  it("sends a verified student who has not finished to the profile step", () => {
    expect(startOf(signedIn(account()), null, null)).toEqual({ step: 3, finished: false, autoAdvance: false });
    expect(startOf(signedIn(account()), draft({ connecting: true }), null)).toEqual({ step: 3, finished: false, autoAdvance: false });
    expect(startOf(signedIn(account()), null, "profile")).toEqual({ step: 3, finished: false, autoAdvance: false });
  });

  it("opens on the finished screen after onboarding", () => {
    const done = account({ onboarding: onboarding({ completed: true, nextStep: "done" }) });
    expect(startOf(signedIn(done), null, null).finished).toBe(true);
  });

  it("keeps the draft for as long as the server's pending email cookie", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
        removeItem: (key: string) => store.delete(key),
      },
    });
    saveDraft(draft());
    expect(readDraft(2000)).toEqual(draft());
    expect(readDraft(1000 + 15 * 60 * 1000 + 1)).toBeNull();
    saveDraft(null);
    expect(readDraft(2000)).toBeNull();
  });

  it("connects GitHub under the base path and comes back to /join", () => {
    expect(CONNECT_HREF).toBe(withBasePath("/api/auth/github?next=/join"));
  });
});

describe("progress rail", () => {
  it("marks completed, active, and upcoming steps", () => {
    expect(stepStatuses({ current: 1, finished: false, hasEmail: false, verified: false })).toEqual({ 1: "active", 2: "upcoming", 3: "upcoming" });
    expect(stepStatuses({ current: 2, finished: false, hasEmail: true, verified: false })).toEqual({ 1: "complete", 2: "active", 3: "upcoming" });
    expect(stepStatuses({ current: 3, finished: true, hasEmail: true, verified: true })).toEqual({ 1: "complete", 2: "complete", 3: "complete" });
  });

  it("announces the current step and only lets you open completed ones", () => {
    const statuses = stepStatuses({ current: 2, finished: false, hasEmail: true, verified: false });
    const html = renderToStaticMarkup(<ProgressRail current={2} statuses={statuses} onVisit={() => undefined} />);
    for (const label of ["Western Email", "Connect GitHub", "Your Profile"]) expect(html).toContain(label);
    expect(html.match(/aria-current="step"/g)?.length).toBe(1);
    expect(html).toMatch(/data-status="active"[^>]*aria-current="step"/);
    expect(html.match(/<button/g)?.length).toBe(3);
    expect(html.match(/disabled=""/g)?.length).toBe(2);
    expect(html.match(/check-mark/g)?.length).toBe(1);
  });
});

describe("finish setup banner", () => {
  it("links to the next step while setup is incomplete", () => {
    expect(renderToStaticMarkup(<SetupBanner me={account()} />)).toContain('href="/lab/uwogitrank/join?step=profile"');
    const unverified = account({ verified: false, onboarding: onboarding({ emailVerified: false, nextStep: "verify" }) });
    expect(renderToStaticMarkup(<SetupBanner me={unverified} />)).toContain('href="/lab/uwogitrank/join"');
    expect(joinHref("verify")).toBe("/join");
  });

  it("disappears once setup is done", () => {
    const done = account({ onboarding: onboarding({ completed: true, nextStep: "done" }) });
    expect(renderToStaticMarkup(<SetupBanner me={done} />)).toBe("");
  });
});

describe("programs", () => {
  it("abbreviates dual degrees and keeps the full name in the title", () => {
    expect(
      programBadge({
        faculty: { slug: "science", name: "Science" },
        program: { slug: "computer-science", name: "Computer Science" },
        secondaryFaculty: { slug: "ivey", name: "Ivey Business School" },
        secondaryProgram: { slug: "hba", name: "HBA" },
      }),
    ).toEqual({ text: "CS + HBA", short: "CS + HBA", title: "Computer Science + HBA", dual: true });
    expect(programBadge({ faculty: null, program: null })).toBeNull();
    expect(programBadge({ faculty: { slug: "law", name: "Law" }, program: { slug: "other", name: "Other" } })?.text).toBe("Law");
  });

  it("builds the same choice from a search match and from the saved account", () => {
    const fromMatch = choiceFromMatch(csHba);
    expect(fromMatch).toEqual({ id: csHba.id, label: "Computer Science + HBA", facultyLabel: "Science / Ivey" });
    const saved = account({
      faculty: "Science",
      facultySlug: "science",
      program: "Computer Science",
      programSlug: "computer-science",
      secondaryFaculty: "Ivey Business School",
      secondaryFacultySlug: "ivey",
      secondaryProgram: "HBA",
      secondaryProgramSlug: "hba",
      programLabel: "Computer Science + HBA",
    });
    expect(choiceFromAccount(saved)).toEqual(fromMatch);
  });

  it("offers every faculty when a program is not listed", () => {
    expect(otherChoices([{ slug: "law", name: "Law", programs: [] }])).toEqual([
      { id: "law:other", label: "Other program in Law", facultyLabel: "Law" },
    ]);
  });
});

describe("profile form", () => {
  it("prefills the GitHub name and requires only a program", () => {
    const values = valuesFromAccount(account());
    expect(values.fullName).toBe("Mona Lisa");
    expect(validateProfile(values, { programRequired: true })).toEqual({ program: "Choose your program from the list." });
    expect(validateProfile({ ...values, program: choiceFromMatch(csHba) }, { programRequired: true })).toEqual({});
  });

  it("takes handles or URLs for links", () => {
    expect(normalizeSocial("@mona", ["x.com"])).toBe("@mona");
    expect(normalizeSocial("x.com/mona", ["x.com"])).toBe("https://x.com/mona");
    expect(normalizeSocial("www.linkedin.com/in/mona", ["linkedin.com"])).toBe("https://www.linkedin.com/in/mona");
    expect(normalizeWebsite("mona.dev")).toBe("https://mona.dev");
    expect(normalizeWebsite("http://mona.dev")).toBe("http://mona.dev");
  });

  it("previews https photo links only", () => {
    expect(photoPreview("https://a.test/me.png")).toBe("https://a.test/me.png");
    expect(photoPreview("http://a.test/me.png")).toBeNull();
    const values = { ...valuesFromAccount(account()), photoUrl: "javascript:alert(1)", websiteUrl: "javascript:alert(1)" };
    expect(Object.keys(validateProfile(values, { programRequired: false }))).toEqual(["photoUrl", "websiteUrl"]);
  });

  it("sends the program only when it changed, and shows an alias only when there is one", () => {
    const program = choiceFromMatch(csHba);
    const values = { ...valuesFromAccount(account()), program, showAlias: true };
    expect(toPatch(values, null)).toMatchObject({ programId: csHba.id, displayPreference: "name" });
    expect(toPatch(values, program)).not.toHaveProperty("programId");
    expect(toPatch({ ...values, alias: " mona.dev " }, program)).toMatchObject({ alias: "mona.dev", displayPreference: "alias" });
  });

  it("puts API errors under the field that caused them", () => {
    expect(fieldErrors(new ApiError(400, "bad_x_url", "That X handle is not valid."))).toEqual({ xUrl: "That X handle is not valid." });
    expect(fieldErrors(new ApiError(500, "internal", "Broken"))).toBeNull();
  });
});
