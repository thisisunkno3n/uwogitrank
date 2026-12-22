import type { FacultyInfo, MyAccount, NamedSlug, ProgramMatch } from "@/ui/types";

const FACULTY_SHORT: Record<string, string> = {
  "health-sciences": "Health Sci",
  "information-and-media-studies": "FIMS",
  ivey: "Ivey",
  schulich: "Schulich",
  "social-science": "Social Sci",
};

const PROGRAM_SHORT: Record<string, string> = {
  "actuarial-science": "ActSci",
  "applied-mathematics": "Applied Math",
  "biomedical-engineering": "Biomed Eng",
  "chemical-engineering": "Chem Eng",
  "civil-engineering": "Civil Eng",
  "computer-engineering": "CE",
  "computer-science": "CS",
  "data-science": "Data Sci",
  economics: "Econ",
  "electrical-engineering": "EE",
  engineering: "Eng",
  "integrated-engineering": "Integrated Eng",
  mathematics: "Math",
  "mechanical-engineering": "Mech Eng",
  "mechatronic-systems-engineering": "Mechatronics",
  "media-information-and-technoculture": "MIT",
  "medical-sciences": "Med Sci",
  "political-science": "Poli Sci",
  psychology: "Psych",
  "software-engineering": "SE",
};

const LONG_NAME = 24;

export function facultyShort(faculty: NamedSlug): string {
  return FACULTY_SHORT[faculty.slug] ?? faculty.name;
}

export interface ProgramPlacement {
  faculty: NamedSlug | null;
  program: NamedSlug | null;
  secondaryFaculty?: NamedSlug | null;
  secondaryProgram?: NamedSlug | null;
}

export interface ProgramBadgeText {
  text: string;
  /** The same badge for a narrow column. */
  short: string;
  title: string;
  dual: boolean;
}

function fullName(faculty: NamedSlug | null | undefined, program: NamedSlug): string {
  return program.slug === "other" && faculty ? `Other, ${faculty.name}` : program.name;
}

function shortName(faculty: NamedSlug | null | undefined, program: NamedSlug): string {
  if (program.slug === "other") return faculty ? facultyShort(faculty) : program.name;
  return PROGRAM_SHORT[program.slug] ?? program.name;
}

/** Badge text for a row. Two programs are abbreviated so `CS + HBA` stays on one line. */
export function programBadge(placement: ProgramPlacement): ProgramBadgeText | null {
  const { faculty, program, secondaryFaculty, secondaryProgram } = placement;
  if (!program) return faculty ? { text: facultyShort(faculty), short: facultyShort(faculty), title: faculty.name, dual: false } : null;
  if (secondaryProgram) {
    const text = `${shortName(faculty, program)} + ${shortName(secondaryFaculty, secondaryProgram)}`;
    return {
      text,
      short: text,
      title: `${fullName(faculty, program)} + ${fullName(secondaryFaculty, secondaryProgram)}`,
      dual: true,
    };
  }
  const title = fullName(faculty, program);
  const compact = program.slug === "other" || program.name.length > LONG_NAME;
  const short = shortName(faculty, program);
  return { text: compact ? short : program.name, short, title, dual: false };
}

/** What the program picker holds: enough to draw the chip and to save it. */
export interface ProgramChoice {
  id: string;
  label: string;
  facultyLabel: string;
}

export function choiceFromMatch(match: ProgramMatch): ProgramChoice {
  const names = [facultyShort({ slug: match.facultySlug, name: match.facultyName })];
  if (match.secondaryFacultySlug && match.secondaryFacultyName) {
    const second = facultyShort({ slug: match.secondaryFacultySlug, name: match.secondaryFacultyName });
    if (!names.includes(second)) names.push(second);
  }
  return { id: match.id, label: match.label, facultyLabel: names.join(" / ") };
}

/** Search leaves "Other" out, so students whose program is not listed pick a faculty instead. */
export function otherChoices(faculties: readonly FacultyInfo[]): ProgramChoice[] {
  return faculties.map((faculty) => ({
    id: `${faculty.slug}:other`,
    label: `Other program in ${faculty.name}`,
    facultyLabel: facultyShort(faculty),
  }));
}

export function choiceFromAccount(me: MyAccount): ProgramChoice | null {
  if (!me.facultySlug || !me.programSlug) return null;
  const facultyLabel = me.faculty ?? me.facultySlug;
  const names = [facultyShort({ slug: me.facultySlug, name: facultyLabel })];
  let id = `${me.facultySlug}:${me.programSlug}`;
  if (me.secondaryFacultySlug && me.secondaryProgramSlug) {
    id += `+${me.secondaryFacultySlug}:${me.secondaryProgramSlug}`;
    const second = facultyShort({ slug: me.secondaryFacultySlug, name: me.secondaryFaculty ?? me.secondaryFacultySlug });
    if (!names.includes(second)) names.push(second);
  }
  const label =
    me.programSlug === "other" && !me.secondaryProgramSlug
      ? `Other program in ${facultyLabel}`
      : (me.programLabel ?? me.program ?? me.programSlug);
  return { id, label, facultyLabel: names.join(" / ") };
}
