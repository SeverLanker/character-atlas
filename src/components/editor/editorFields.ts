import { uid, type Entry } from "../../model";

export const entry = (): Entry => ({ id: uid(), title: "", text: "" });
export const textFields = [
  { key: "title" as const, label: "标题" },
  { key: "text" as const, label: "内容", type: "textarea" as const },
];
