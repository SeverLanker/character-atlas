import type { Overrides, Profile, Version } from "../../model";

export function EditorProse({
  hidden,
  version,
  profile,
  patch,
  field,
  label,
  rows = 4,
}: {
  hidden: boolean;
  version: Version;
  profile: Profile;
  patch: (patch: Overrides) => void;
  field:
    | "quote"
    | "summary"
    | "personality"
    | "appearance"
    | "background"
    | "statusNote";
  label: string;
  rows?: number;
}) {
  return (
    <label className="field">
      <span>
        {label}
        {hidden && (
          <small>
            {version.secret.overrides[field] !== undefined ? "独立内容" : "沿用表层"}
          </small>
        )}
      </span>
      <textarea
        rows={rows}
        value={profile[field]}
        onChange={(e) => patch({ [field]: e.target.value })}
      />
    </label>
  );
}
