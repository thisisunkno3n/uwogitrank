"use client";

import { useEffect, useState, type ComponentType, type RefObject } from "react";
import { updateMe } from "@/ui/api";
import { AvatarPicker } from "@/ui/AvatarPicker";
import { GlobeIcon, LinkedInIcon, UserIcon, XIcon, type IconProps } from "@/ui/icons";
import { ProgramCombobox } from "@/ui/ProgramCombobox";
import {
  fieldErrors,
  toPatch,
  validateProfile,
  valuesFromAccount,
  type ProfileErrors,
  type ProfileField,
  type ProfileValues,
} from "@/ui/profileForm";
import { choiceFromAccount } from "@/ui/programs";
import type { MyAccount } from "@/ui/types";

export interface ProfileForm {
  values: ProfileValues;
  errors: ProfileErrors;
  failure: unknown;
  saving: boolean;
  set: (patch: Partial<ProfileValues>) => void;
  /** Validates, saves, and returns the saved account, or null when something needs fixing. */
  save: (after?: () => Promise<MyAccount>) => Promise<MyAccount | null>;
}

/** `draft` keeps unsaved edits while the form is unmounted, such as when a student revisits an earlier step. */
export function useProfileForm(me: MyAccount, programRequired: boolean, draft?: RefObject<ProfileValues | null>): ProfileForm {
  const [values, setValues] = useState(() => draft?.current ?? valuesFromAccount(me));
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [failure, setFailure] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (draft) draft.current = values;
  }, [draft, values]);

  function reject(next: ProfileErrors) {
    setErrors(next);
    const first = Object.keys(next)[0];
    if (first) window.requestAnimationFrame(() => document.getElementById(`profile-${first}`)?.focus());
  }

  return {
    values,
    errors,
    failure,
    saving,
    set(patch) {
      setValues((current) => ({ ...current, ...patch }));
      setErrors((current) => {
        const next = { ...current };
        for (const key of Object.keys(patch)) delete next[key as ProfileField];
        return next;
      });
    },
    async save(after) {
      const problems = validateProfile(values, { programRequired });
      setFailure(null);
      if (Object.keys(problems).length > 0) {
        reject(problems);
        return null;
      }
      setErrors({});
      setSaving(true);
      try {
        let saved = await updateMe(toPatch(values, choiceFromAccount(me)));
        if (after) saved = await after();
        setValues(valuesFromAccount(saved));
        return saved;
      } catch (caught) {
        const placed = fieldErrors(caught);
        if (placed) reject(placed);
        else setFailure(caught);
        return null;
      } finally {
        setSaving(false);
      }
    },
  };
}

function TextField({
  field,
  label,
  form,
  icon: Icon,
  placeholder,
  maxLength,
  autoComplete = "off",
  hint,
  optional = false,
}: {
  field: "fullName" | "alias" | "xUrl" | "linkedinUrl" | "websiteUrl";
  label: string;
  form: ProfileForm;
  icon?: ComponentType<IconProps>;
  placeholder?: string;
  maxLength?: number;
  autoComplete?: string;
  hint?: string;
  optional?: boolean;
}) {
  const id = `profile-${field}`;
  const error = form.errors[field];
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
        {optional ? <span className="optional">Optional</span> : null}
      </label>
      <div className="input-wrap">
        {Icon ? <Icon size={16} /> : null}
        <input
          id={id}
          type="text"
          value={form.values[field]}
          placeholder={placeholder}
          maxLength={maxLength}
          autoComplete={autoComplete}
          autoCapitalize={Icon && field !== "fullName" ? "none" : undefined}
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) => form.set({ [field]: event.target.value })}
        />
      </div>
      {error ? (
        <p className="field-error" id={`${id}-error`} role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="field-hint" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function ProfileFields({ me, form, programRequired }: { me: MyAccount; form: ProfileForm; programRequired: boolean }) {
  const { values, errors, set } = form;
  const hasAlias = values.alias.trim().length > 0;
  const shownAs = values.showAlias && hasAlias ? values.alias.trim() : values.fullName.trim() || me.displayName || me.login;
  return (
    <div className="fields">
      <AvatarPicker me={me} photoUrl={values.photoUrl} onPhotoUrl={(photoUrl) => set({ photoUrl })} error={errors.photoUrl} />
      <div className="field-pair">
        <TextField field="fullName" label="Full name" form={form} icon={UserIcon} maxLength={80} autoComplete="name" />
        <TextField field="alias" label="Alias" form={form} maxLength={32} autoComplete="nickname" optional />
      </div>
      <label className="switch" data-disabled={hasAlias ? undefined : "true"}>
        <input
          type="checkbox"
          role="switch"
          checked={values.showAlias && hasAlias}
          disabled={!hasAlias}
          onChange={(event) => set({ showAlias: event.target.checked })}
        />
        <span className="switch-track" aria-hidden="true" />
        <span>
          Show my alias on the leaderboard
          <span className="field-hint">You appear as {shownAs}.</span>
        </span>
      </label>
      <ProgramCombobox
        id="profile-program"
        value={values.program}
        onChange={(program) => set({ program })}
        error={errors.program}
        required={programRequired}
      />
      <fieldset className="links-set">
        <legend className="field-label">
          Links <span className="optional">Optional</span>
        </legend>
        <TextField field="xUrl" label="X" form={form} icon={XIcon} placeholder="@handle or URL" />
        <TextField field="linkedinUrl" label="LinkedIn" form={form} icon={LinkedInIcon} placeholder="@handle or URL" />
        <TextField field="websiteUrl" label="Website" form={form} icon={GlobeIcon} placeholder="yourname.dev" />
      </fieldset>
    </div>
  );
}
