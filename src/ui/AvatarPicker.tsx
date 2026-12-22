"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { ApiError, resetAvatar, uploadAvatar } from "@/ui/api";
import { Avatar } from "@/ui/Avatar";
import { accountName } from "@/ui/format";
import { GitHubIcon, LinkIcon, UploadIcon } from "@/ui/icons";
import { squarePhoto } from "@/ui/image";
import { photoPreview } from "@/ui/profileForm";
import type { MyAccount } from "@/ui/types";
import { publishViewer } from "@/ui/viewer";

/** Uploads and resets save right away. A pasted link saves with the rest of the form. */
export function AvatarPicker({
  me,
  photoUrl,
  onPhotoUrl,
  error,
}: {
  me: MyAccount;
  photoUrl: string | null;
  onPhotoUrl: (next: string | null) => void;
  error?: string;
}) {
  const file = useRef<HTMLInputElement>(null);
  const linkInput = useRef<HTMLInputElement>(null);
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!localPreview) return;
    return () => URL.revokeObjectURL(localPreview);
  }, [localPreview]);

  const githubUrl = me.avatarUrl ?? null;
  const shown = photoPreview(photoUrl) ?? localPreview ?? me.effectiveAvatarUrl ?? githubUrl;
  const custom = Boolean(me.customAvatarUrl || localPreview || photoUrl?.trim());

  function openLink() {
    onPhotoUrl(photoUrl ?? "");
    window.requestAnimationFrame(() => linkInput.current?.focus());
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0];
    event.target.value = "";
    if (!picked) return;
    setBusy(true);
    setNote(null);
    try {
      const photo = await squarePhoto(picked);
      publishViewer(await uploadAvatar(photo));
      setLocalPreview(URL.createObjectURL(photo));
      onPhotoUrl(null);
      setNote({ ok: true, text: "Photo saved." });
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 501) {
        setNote({ ok: false, text: "Photo uploads are not available yet. Paste an image link, or keep your GitHub photo." });
        openLink();
      } else {
        setNote({ ok: false, text: caught instanceof Error ? caught.message : "The photo could not be saved." });
      }
    } finally {
      setBusy(false);
    }
  }

  async function onReset() {
    setBusy(true);
    setNote(null);
    try {
      if (me.customAvatarUrl) publishViewer(await resetAvatar());
      setLocalPreview(null);
      onPhotoUrl(null);
      setNote({ ok: true, text: "Using your GitHub photo." });
    } catch (caught) {
      setNote({ ok: false, text: caught instanceof Error ? caught.message : "The photo could not be reset." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="photo" role="group" aria-labelledby="profile-photo-label">
      <span className="photo-frame" data-busy={busy ? "true" : undefined}>
        <Avatar
          contributor={{ login: me.login, displayName: accountName(me), avatarUrl: shown }}
          size={76}
          onFail={(url) => {
            if (url === photoPreview(photoUrl)) setNote({ ok: false, text: "That link did not load as an image." });
          }}
        />
      </span>
      <div className="photo-body">
        <span className="field-label" id="profile-photo-label">
          Profile picture <span className="optional">Optional</span>
        </span>
        <div className="photo-acts">
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => file.current?.click()}>
            <UploadIcon size={16} />
            {busy ? "Saving" : "Upload"}
          </button>
          {custom ? (
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void onReset()}>
              <GitHubIcon size={15} />
              Use GitHub photo
            </button>
          ) : null}
          {photoUrl === null ? (
            <button type="button" className="text-btn" onClick={openLink}>
              Use a link
            </button>
          ) : null}
        </div>
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden aria-label="Upload a profile picture" onChange={(event) => void onFile(event)} />
      </div>
      {photoUrl === null ? null : (
        <div className="photo-link">
          <label className="field-label" htmlFor="profile-photoUrl">
            Image link
          </label>
          <div className="input-wrap">
            <LinkIcon />
            <input
              ref={linkInput}
              id="profile-photoUrl"
              type="url"
              inputMode="url"
              placeholder="https://"
              value={photoUrl}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "profile-photoUrl-error" : undefined}
              onChange={(event) => {
                setNote(null);
                onPhotoUrl(event.target.value);
              }}
            />
          </div>
          {error ? (
            <p className="field-error" id="profile-photoUrl-error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      )}
      <p className={note?.ok === false ? "photo-note field-error" : "photo-note field-hint"} role="status">
        {note?.text}
      </p>
    </div>
  );
}
