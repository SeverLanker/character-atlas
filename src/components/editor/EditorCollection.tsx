import { uid, type Overrides, type Profile } from "../../model";
import { ListEditor } from "./ListEditor";
import { entry, textFields } from "./editorFields";

export function EditorCollection({
  profile,
  patch,
  onUpload,
  onPickItems,
}: {
  profile: Profile;
  patch: (patch: Overrides) => void;
  onUpload: (file: File) => Promise<string>;
  onPickItems: () => void;
}) {
  return (
    <>
  <ListEditor
    title="物品"
    items={profile.items}
    onAdd={() => onPickItems()}
    fields={[
      { key: "image", label: "物品图片", type: "image" },
      ...textFields,
    ]}
    add={() => ({ ...entry(), image: "" })}
    onChange={(items) => patch({ items })}
    onUpload={onUpload}
  />
  <ListEditor
    title="照片与设定图片"
    items={profile.gallery}
    fields={[
      { key: "image", label: "图片", type: "image" },
      { key: "caption", label: "图片说明" },
    ]}
    add={() => ({ id: uid(), image: "", caption: "" })}
    onChange={(gallery) => patch({ gallery })}
    onUpload={onUpload}
  />
    </>
  );
}
