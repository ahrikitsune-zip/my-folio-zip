// The editor's building blocks, shared by pages and sticky notes so both edit the same way.
import StarterKit from "@tiptap/starter-kit";
import { Color, TextStyle } from "@tiptap/extension-text-style";
import { Highlight } from "@tiptap/extension-highlight";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Details, DetailsContent, DetailsSummary } from "@tiptap/extension-details";
import { tableExtensions } from "./tables";
import { FoldHeadings } from "./foldHeadings";
import { FolioImage, Gallery, ImageDrop } from "./image";
import { PageLinks } from "./insert";
import { DateChip } from "./dates";
import { TileCell, TileRow } from "./tileRow";
import TextAlign from "@tiptap/extension-text-align";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import { InkBlock } from "./inkBlock";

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
  PageLinks,
  DateChip,
  TileRow,
  TileCell,
  TextAlign.configure({ types: ["heading", "paragraph"] }),
  Subscript,
  Superscript,
  InkBlock,
];
