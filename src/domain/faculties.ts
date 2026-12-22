import catalog from "../../data/faculties.json";

export interface ProgramInfo {
  slug: string;
  name: string;
}

export interface FacultyInfo {
  slug: string;
  name: string;
  programs: ProgramInfo[];
}

export function listFaculties(): FacultyInfo[] {
  return catalog.faculties;
}

export function resolveFaculty(input: string): FacultyInfo | null {
  const key = input.trim().toLowerCase();
  return (
    catalog.faculties.find((faculty) => faculty.slug === key || faculty.name.toLowerCase() === key) ?? null
  );
}

export function resolveProgram(faculty: FacultyInfo, input: string): ProgramInfo | null {
  const key = input.trim().toLowerCase();
  return faculty.programs.find((program) => program.slug === key || program.name.toLowerCase() === key) ?? null;
}

export function programExists(input: string): boolean {
  const key = input.trim().toLowerCase();
  return catalog.faculties.some((faculty) =>
    faculty.programs.some((program) => program.slug === key || program.name.toLowerCase() === key),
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
