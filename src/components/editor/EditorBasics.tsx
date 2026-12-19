import {
  basicLabels,
  type Basics,
  type Overrides,
  type Profile,
  type Version,
} from "../../model";

export function EditorBasics({
  hidden,
  version,
  profile,
  patch,
  onBasicInherit,
}: {
  hidden: boolean;
  version: Version;
  profile: Profile;
  patch: (patch: Overrides) => void;
  onBasicInherit: (key: keyof Basics) => void;
}) {
  return (
    <div className="edit-basics">
      {(Object.keys(basicLabels) as (keyof Basics)[]).map((key) => (
        <label className="field" key={key}>
          <span>
            {basicLabels[key]}
            {hidden && (
              <button
                className="inherit-link"
                onClick={(e) => {
                  e.preventDefault();
                  onBasicInherit(key);
                }}
                disabled={version.secret.overrides.basics?.[key] === undefined}
              >
                {version.secret.overrides.basics?.[key] !== undefined
                  ? "恢复沿用"
                  : "沿用表层"}
              </button>
            )}
          </span>
          <input
            value={profile.basics[key] ?? ""}
            placeholder={key === "measurements" ? "胸围 / 腰围 / 臀围（cm）" : undefined}
            onChange={(e) => patch({ basics: { [key]: e.target.value } })}
          />
        </label>
      ))}
    </div>
  );
}
