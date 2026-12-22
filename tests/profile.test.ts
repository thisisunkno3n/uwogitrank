import { describe, expect, it } from "vitest";
import { MemoryStore } from "@/db/memory";
import {
  effectiveAvatarUrl,
  effectiveDisplayName,
  normalizeLinkedinUrl,
  normalizeWebsiteUrl,
  normalizeXUrl,
} from "@/domain/profile";
import { buildLeaderboard, getPublicProfile, myAccount, updateMyProfile } from "@/server/actions";
import { handleAvatarDelete, handleAvatarUpload, handleMe, handleUpdateMe } from "@/server/handlers";
import { addStudent, appDeps, authedRequest, NOW, testConfig } from "./helpers";

describe("profile validation and display", () => {
  it("normalizes X and LinkedIn handles and rejects dangerous URLs", () => {
    expect(normalizeXUrl("@westernmustangs")).toBe("https://x.com/westernmustangs");
    expect(normalizeXUrl("westernmustangs")).toBe("https://x.com/westernmustangs");
    expect(normalizeLinkedinUrl("ada-lovelace")).toBe("https://www.linkedin.com/in/ada-lovelace");
    expect(normalizeWebsiteUrl("https://example.com/ada")).toBe("https://example.com/ada");
    expect(normalizeWebsiteUrl("http://example.com")).toBe("http://example.com/");
    expect(() => normalizeWebsiteUrl("javascript:alert(1)")).toThrow(/not allowed|valid URL|https/);
    expect(() => normalizeWebsiteUrl("data:text/html,hi")).toThrow(/not allowed|valid URL|https/);
    expect(() => normalizeXUrl("https://evil.example/ada")).toThrow(/x.com/);
  });

  it("resolves display name and avatar from preference and custom photo", async () => {
    const store = new MemoryStore();
    const user = await addStudent(store, "ada", { faculty: "science", program: "computer-science" });
    await store.updateProfile(
      user.id,
      {
        fullName: "Ada Lovelace",
        alias: "ada",
        displayPreference: "alias",
        customAvatarUrl: "https://cdn.example/ada.png",
      },
      NOW,
    );
    const fresh = (await store.getUserById(user.id))!;
    expect(effectiveDisplayName(fresh)).toBe("ada");
    expect(effectiveAvatarUrl(fresh)).toBe("https://cdn.example/ada.png");
    await store.updateProfile(user.id, { displayPreference: "name" }, NOW);
    expect(effectiveDisplayName((await store.getUserById(user.id))!)).toBe("Ada Lovelace");
  });

  it("lets a signed-in unverified student save profile fields and clears optional values", async () => {
    const store = new MemoryStore();
    const user = await addStudent(store, "newbie", { verified: false });
    const updated = await updateMyProfile(
      store,
      user.id,
      {
        faculty: "science",
        program: "computer-science",
        secondaryFaculty: "ivey",
        secondaryProgram: "hba",
        fullName: "New Bee",
        alias: "nb",
        displayPreference: "alias",
        xUrl: "@newbie",
        linkedinUrl: "newbie-uwo",
        websiteUrl: "https://newbie.example",
      },
      NOW,
    );
    expect(updated.facultySlug).toBe("science");
    expect(updated.secondaryProgramSlug).toBe("hba");
    expect(updated.xUrl).toBe("https://x.com/newbie");
    const cleared = await updateMyProfile(store, user.id, { alias: "", xUrl: "", websiteUrl: "" }, NOW);
    expect(cleared.alias).toBeNull();
    expect(cleared.xUrl).toBeNull();
    expect(cleared.websiteUrl).toBeNull();
  });

  it("keeps PATCH { faculty, program } working and rejects a matching secondary pair", async () => {
    const store = new MemoryStore();
    const user = await addStudent(store, "grace");
    const config = testConfig();
    const deps = appDeps(store, { config, now: NOW });
    const response = await handleUpdateMe(
      authedRequest("http://localhost:3000/api/me", user.id, config, {
        method: "PATCH",
        body: JSON.stringify({ faculty: "science", program: "computer-science" }),
      }),
      deps,
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { programSlug: string; onboarding: { nextStep: string } };
    expect(body.programSlug).toBe("computer-science");
    await expect(
      updateMyProfile(
        store,
        user.id,
        { secondaryFaculty: "science", secondaryProgram: "computer-science" },
        NOW,
      ),
    ).rejects.toMatchObject({ code: "bad_secondary" });
  });

  it("does not let GitHub login overwrite chosen profile fields", async () => {
    const store = new MemoryStore();
    const user = await addStudent(store, "octocat", { faculty: "science", program: "computer-science" });
    await store.updateProfile(
      user.id,
      {
        fullName: "Chosen Name",
        alias: "octo",
        displayPreference: "alias",
        customAvatarUrl: "https://cdn.example/octo.png",
        xUrl: "https://x.com/octocat",
        secondaryFacultySlug: "ivey",
        secondaryProgramSlug: "hba",
      },
      NOW,
    );
    const again = await store.upsertGitHubUser(
      {
        githubId: user.githubId,
        login: "octocat",
        displayName: "GitHub Name",
        avatarUrl: "https://github.com/octocat.png",
        htmlUrl: "https://github.com/octocat",
      },
      NOW,
    );
    expect(again.displayName).toBe("GitHub Name");
    expect(again.avatarUrl).toBe("https://github.com/octocat.png");
    expect(again.fullName).toBe("Chosen Name");
    expect(again.alias).toBe("octo");
    expect(again.displayPreference).toBe("alias");
    expect(again.customAvatarUrl).toBe("https://cdn.example/octo.png");
    expect(again.xUrl).toBe("https://x.com/octocat");
    expect(again.programSlug).toBe("computer-science");
    expect(again.secondaryProgramSlug).toBe("hba");
  });

  it("returns resolved leaderboard names and matches dual-degree filters", async () => {
    const store = new MemoryStore();
    const dual = await addStudent(store, "dual", { faculty: "science", program: "computer-science" });
    await store.updateProfile(
      dual.id,
      {
        fullName: "Dual Student",
        secondaryFacultySlug: "ivey",
        secondaryProgramSlug: "hba",
        xUrl: "https://x.com/dual",
      },
      NOW,
    );
    await addStudent(store, "plain", { faculty: "science", program: "biology" });
    const board = await buildLeaderboard({
      store,
      periodRaw: "all",
      facultyRaw: "ivey",
      programRaw: "hba",
      viewerId: null,
      publicAppUrl: "https://felixjeong.com/lab/uwogitrank",
      now: NOW,
    });
    expect(board.rows).toHaveLength(1);
    expect(board.rows[0]?.contributor.displayName).toBe("Dual Student");
    expect(board.rows[0]?.programLabel).toBe("Computer Science + HBA");
    expect(board.rows[0]?.secondaryProgram?.slug).toBe("hba");
    expect(board.rows[0]?.xUrl).toBe("https://x.com/dual");
    const profile = await getPublicProfile({
      store,
      login: "dual",
      viewerId: null,
      publicAppUrl: "https://felixjeong.com/lab/uwogitrank",
      now: NOW,
    });
    expect(profile.contributor.displayName).toBe("Dual Student");
    expect(profile.programLabel).toBe("Computer Science + HBA");
  });

  it("includes onboarding state on GET /api/me", async () => {
    const store = new MemoryStore();
    const user = await addStudent(store, "mei", { verified: false });
    const config = testConfig();
    const response = await handleMe(authedRequest("http://localhost:3000/api/me", user.id, config), appDeps(store, { config }));
    const body = (await response.json()) as {
      effectiveDisplayName: string;
      onboarding: { githubConnected: boolean; emailVerified: boolean; nextStep: string };
    };
    expect(body.effectiveDisplayName).toBe("mei");
    expect(body.onboarding).toMatchObject({ githubConnected: true, emailVerified: false, nextStep: "verify" });
  });

  it("returns 501 for avatar upload when storage is not configured and DELETE clears the custom photo", async () => {
    const store = new MemoryStore();
    const user = await addStudent(store, "photo");
    await store.updateProfile(user.id, { customAvatarUrl: "https://cdn.example/photo.png" }, NOW);
    const config = testConfig();
    const deps = appDeps(store, { config, now: NOW });
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const form = new FormData();
    form.set("file", new File([png], "avatar.png", { type: "image/png" }));
    await expect(
      handleAvatarUpload(
        authedRequest("http://localhost:3000/api/me/avatar", user.id, config, { method: "POST", body: form }),
        deps,
      ),
    ).rejects.toMatchObject({ status: 501, code: "avatar_unconfigured" });
    const deleted = await handleAvatarDelete(
      authedRequest("http://localhost:3000/api/me/avatar", user.id, config, { method: "DELETE" }),
      deps,
    );
    expect(deleted.status).toBe(200);
    expect(((await deleted.json()) as { customAvatarUrl: string | null }).customAvatarUrl).toBeNull();
    const account = await myAccount(store, (await store.getUserById(user.id))!, config.publicAppUrl, NOW);
    expect(account.effectiveAvatarUrl).toBeNull();
  });
});
