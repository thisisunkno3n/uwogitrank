import { ApiError } from "@/ui/api";
import { choiceFromAccount, type ProgramChoice } from "@/ui/programs";
import type { MyAccount, ProfilePatchBody } from "@/ui/types";

export interface ProfileValues {
  fullName: string;
  alias: string;
  showAlias: boolean;
  program: ProgramChoice | null;
  xUrl: string;
  linkedinUrl: string;
  websiteUrl: string;
  /** Draft for a pasted photo link. Null while the link field is closed. */
  photoUrl: string | null;
}

export type ProfileField = "fullName" | "alias" | "program" | "xUrl" | "linkedinUrl" | "websiteUrl" | "photoUrl";
export type ProfileErrors = Partial<Record<ProfileField, string>>;

export function valuesFromAccount(me: MyAccount): ProfileValues {
  return {
    fullName: me.fullName ?? me.displayName ?? "",
    alias: me.alias ?? "",
    showAlias: me.displayPreference === "alias",
    program: choiceFromAccount(me),
    xUrl: me.xUrl ?? "",
    linkedinUrl: me.linkedinUrl ?? "",
    websiteUrl: me.websiteUrl ?? "",
    photoUrl: null,
  };
}

/** The API reads `x.com/me` as a handle, so give pasted hosts a scheme. Handles pass through. */
export function normalizeSocial(input: string, hosts: readonly string[]): string {
  const value = input.trim();
  const bare = value.replace(/^https?:\/\//i, "");
  const host = bare.split("/")[0]!.toLowerCase().replace(/^www\./, "");
  return hosts.includes(host) ? `https://${bare}` : value;
}

export function normalizeWebsite(input: string): string {
  const value = input.trim();
  if (!value || /^[a-z][a-z0-9+.-]*:/i.test(value)) return value;
  return `https://${value}`;
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export function photoPreview(photoUrl: string | null): string | null {
  const value = photoUrl?.trim() ?? "";
  return value && isHttpsUrl(value) ? value : null;
}

export function validateProfile(values: ProfileValues, options: { programRequired: boolean }): ProfileErrors {
  const errors: ProfileErrors = {};
  if (options.programRequired && !values.program) errors.program = "Choose your program from the list.";
  if (values.photoUrl?.trim() && !photoPreview(values.photoUrl)) errors.photoUrl = "Use a link that starts with https://.";
  if (values.websiteUrl.trim()) {
    try {
      const url = new URL(normalizeWebsite(values.websiteUrl));
      if (!/^https?:$/.test(url.protocol) || !url.hostname.includes(".")) throw new Error("not a website");
    } catch {
      errors.websiteUrl = "Enter a website such as yourname.dev.";
    }
  }
  return errors;
}

export function toPatch(values: ProfileValues, saved: ProgramChoice | null): ProfilePatchBody {
  const alias = values.alias.trim();
  const patch: ProfilePatchBody = {
    fullName: values.fullName.trim(),
    alias,
    displayPreference: values.showAlias && alias ? "alias" : "name",
    xUrl: normalizeSocial(values.xUrl, ["x.com", "twitter.com"]),
    linkedinUrl: normalizeSocial(values.linkedinUrl, ["linkedin.com"]),
    websiteUrl: normalizeWebsite(values.websiteUrl),
  };
  if (values.program && values.program.id !== saved?.id) patch.programId = values.program.id;
  if (values.photoUrl?.trim()) patch.customAvatarUrl = values.photoUrl.trim();
  return patch;
}

const FIELD_BY_CODE: Record<string, ProfileField> = {
  bad_full_name: "fullName",
  bad_alias: "alias",
  bad_program: "program",
  bad_faculty: "program",
  bad_secondary: "program",
  profile_incomplete: "program",
  bad_x_url: "xUrl",
  bad_linkedin_url: "linkedinUrl",
};

/** Put an API error under the field that caused it, or return null when it belongs to the whole form. */
export function fieldErrors(error: unknown): ProfileErrors | null {
  if (!(error instanceof ApiError)) return null;
  const field = FIELD_BY_CODE[error.code];
  return field ? { [field]: error.message } : null;
}
