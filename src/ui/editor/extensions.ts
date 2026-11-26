// The editor's building blocks, shared by pages and sticky notes so both edit the same way.
import StarterKit from "@tiptap/starter-kit";
import { Color, TextStyle } from "@tiptap/extension-text-style";
import { Highlight } from "@tiptap/extension-highlight";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Details, DetailsContent, DetailsSummary } from "@tiptap/extension-details";
import { tableExtensions } from "./tables";
import { FoldHeadings } from "./foldHeadings";
import { FolioImage, Gallery, ImageDrop } from "./image";

export const extensions = [
  StarterKit.configure({ link: { openOnClick: false, autolink: true }, heading: { levels: [1, 2, 3] } }),
  TextStyle,
  Color,
  Highlight.configure({ multicolor: true }),
  TaskList,
  TaskItem.configure({ nested: true }),
  Details.configure({ persist: true, HTMLAttributes: { class: "toggle" } }),
  DetailsSummary,
  DetailsContent,
  ...tableExtensions,
  FoldHeadings,
  FolioImage,
  Gallery,
  ImageDrop,
];
