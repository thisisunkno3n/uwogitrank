import catalog from "../../data/faculties.json";

export interface ProgramInfo {
  slug: string;
  name: string;
  aliases?: string[];
}

export interface FacultyInfo {
  slug: string;
  name: string;
  aliases?: string[];
  programs: ProgramInfo[];
}

export interface DualDegreeInfo {
  label: string;
  aliases?: string[];
  facultySlug: string;
  programSlug: string;
  secondaryFacultySlug: string;
  secondaryProgramSlug: string;
}

interface CatalogFile {
  note: string;
  faculties: FacultyInfo[];
  dualDegrees: DualDegreeInfo[];
}

const data = catalog as CatalogFile;

export function catalogNote(): string {
  return data.note;
}

export function listFaculties(): FacultyInfo[] {
  return data.faculties.map((faculty) => ({
    slug: faculty.slug,
    name: faculty.name,
    programs: faculty.programs.map((program) => ({ slug: program.slug, name: program.name })),
  }));
}

export function listFacultiesWithAliases(): FacultyInfo[] {
  return data.faculties;
}

export function listDualDegrees(): DualDegreeInfo[] {
  return data.dualDegrees;
}

function matchesKey(value: string, key: string): boolean {
  return value.trim().toLowerCase() === key;
}

export function resolveFaculty(input: string): FacultyInfo | null {
  const key = input.trim().toLowerCase();
  return (
    data.faculties.find(
      (faculty) =>
        faculty.slug === key ||
        matchesKey(faculty.name, key) ||
        (faculty.aliases ?? []).some((alias) => matchesKey(alias, key)),
    ) ?? null
  );
}

export function resolveProgram(faculty: FacultyInfo, input: string): ProgramInfo | null {
  const key = input.trim().toLowerCase();
  const full = data.faculties.find((item) => item.slug === faculty.slug) ?? faculty;
  return (
    full.programs.find(
      (program) =>
        program.slug === key ||
        matchesKey(program.name, key) ||
        (program.aliases ?? []).some((alias) => matchesKey(alias, key)),
    ) ?? null
  );
}

export function programExists(input: string): boolean {
  const key = input.trim().toLowerCase();
  return data.faculties.some((faculty) =>
    faculty.programs.some(
      (program) =>
        program.slug === key ||
        matchesKey(program.name, key) ||
        (program.aliases ?? []).some((alias) => matchesKey(alias, key)),
    ),
  );
}

export function facultyName(slug: string | null): string | null {
  if (!slug) return null;
  return resolveFaculty(slug)?.name ?? slug;
}

export function programName(facultySlug: string | null, programSlug: string | null): string | null {
  if (!programSlug) return null;
  if (!facultySlug) return programSlug;
  const faculty = resolveFaculty(facultySlug);
  if (!faculty) return programSlug;
  return resolveProgram(faculty, programSlug)?.name ?? programSlug;
}

export function programIdFor(
  facultySlug: string,
  programSlug: string,
  secondaryFacultySlug?: string | null,
  secondaryProgramSlug?: string | null,
): string {
  const primary = `${facultySlug}:${programSlug}`;
  if (secondaryFacultySlug && secondaryProgramSlug) {
    return `${primary}+${secondaryFacultySlug}:${secondaryProgramSlug}`;
  }
  return primary;
}

export function parseProgramId(id: string): {
  facultySlug: string;
  programSlug: string;
  secondaryFacultySlug: string | null;
  secondaryProgramSlug: string | null;
} | null {
  const trimmed = id.trim();
  const dual = /^([a-z0-9-]+):([a-z0-9-]+)\+([a-z0-9-]+):([a-z0-9-]+)$/i.exec(trimmed);
  if (dual) {
    return {
      facultySlug: dual[1]!.toLowerCase(),
      programSlug: dual[2]!.toLowerCase(),
      secondaryFacultySlug: dual[3]!.toLowerCase(),
      secondaryProgramSlug: dual[4]!.toLowerCase(),
    };
  }
  const single = /^([a-z0-9-]+):([a-z0-9-]+)$/i.exec(trimmed);
  if (!single) return null;
  return {
    facultySlug: single[1]!.toLowerCase(),
    programSlug: single[2]!.toLowerCase(),
    secondaryFacultySlug: null,
    secondaryProgramSlug: null,
  };
}

export function dualDegreeLabel(
  facultySlug: string | null,
  programSlug: string | null,
  secondaryFacultySlug: string | null,
  secondaryProgramSlug: string | null,
): string | null {
  const primary = programName(facultySlug, programSlug);
  if (!primary) return null;
  const secondary = programName(secondaryFacultySlug, secondaryProgramSlug);
  if (!secondary) return primary;
  return `${primary} + ${secondary}`;
}
