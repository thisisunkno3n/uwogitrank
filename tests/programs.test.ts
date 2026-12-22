import { describe, expect, it } from "vitest";
import { searchPrograms } from "@/domain/programSearch";
import { handleProgramSearch } from "@/server/handlers";
import { resolveFaculty, resolveProgram } from "@/domain/faculties";

function ids(query: string): string[] {
  return searchPrograms(query).map((match) => match.id);
}

describe("program search", () => {
  it("matches MIT and FIMS aliases to Media, Information, and Technoculture", () => {
    const mit = searchPrograms("MIT")[0];
    expect(mit).toMatchObject({
      facultySlug: "information-and-media-studies",
      programSlug: "media-information-and-technoculture",
      isDualDegree: false,
    });
    expect(searchPrograms("fims")[0]?.programSlug).toBe("media-information-and-technoculture");
    expect(searchPrograms("media information technoculture")[0]?.programSlug).toBe(
      "media-information-and-technoculture",
    );
  });

  it("matches compsci aliases and typo compscii", () => {
    expect(searchPrograms("compsci")[0]).toMatchObject({
      facultySlug: "science",
      programSlug: "computer-science",
    });
    expect(searchPrograms("compscii")[0]).toMatchObject({
      programSlug: "computer-science",
      isDualDegree: false,
    });
    expect(searchPrograms("MIT")[0]?.isDualDegree).toBe(false);
    expect(searchPrograms("hba")[0]).toMatchObject({ programSlug: "hba", isDualDegree: false });
    expect(searchPrograms("comp sci")[0]?.programSlug).toBe("computer-science");
  });

  it("resolves dual-degree queries to primary and secondary programs", () => {
    for (const query of ["compsci + hba", "CS HBA", "cs + hba", "cs/ivey"]) {
      const match = searchPrograms(query)[0];
      expect(match, query).toMatchObject({
        isDualDegree: true,
        facultySlug: "science",
        programSlug: "computer-science",
        secondaryFacultySlug: "ivey",
        secondaryProgramSlug: "hba",
      });
    }
    expect(searchPrograms("se + ivey")[0]).toMatchObject({
      facultySlug: "engineering",
      programSlug: "software-engineering",
      secondaryFacultySlug: "ivey",
      secondaryProgramSlug: "hba",
    });
    expect(searchPrograms("mit + cs")[0]).toMatchObject({
      isDualDegree: true,
      facultySlug: "information-and-media-studies",
      programSlug: "media-information-and-technoculture",
      secondaryFacultySlug: "science",
      secondaryProgramSlug: "computer-science",
    });
  });

  it("returns no matches for an empty query and at most 8 ranked results", () => {
    expect(searchPrograms("")).toEqual([]);
    expect(searchPrograms("   ")).toEqual([]);
    expect(searchPrograms("engineering").length).toBeLessThanOrEqual(8);
    expect(searchPrograms("cs").length).toBeGreaterThan(0);
    expect(searchPrograms("cs").map((match) => match.programSlug)).not.toContain("mathematics");
    expect(searchPrograms("cs")[0]?.programSlug).toBe("computer-science");
  });

  it("exposes GET /api/programs/search", async () => {
    const response = handleProgramSearch(new Request("http://localhost:3000/api/programs/search?q=MIT"));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { matches: { programSlug: string }[] };
    expect(body.matches[0]?.programSlug).toBe("media-information-and-technoculture");
  });

  it("keeps Computer Science under Science and Software Engineering under Engineering", () => {
    const science = resolveFaculty("science");
    const engineering = resolveFaculty("engineering");
    expect(resolveProgram(science!, "cs")?.slug).toBe("computer-science");
    expect(resolveProgram(engineering!, "se")?.slug).toBe("software-engineering");
    expect(ids("hba")[0]).toContain("ivey:hba");
  });
});
