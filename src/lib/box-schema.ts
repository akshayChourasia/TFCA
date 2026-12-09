import { z } from "zod";
import { SLOT_KEYS } from "@/templates/types";

/** Validation for a free-layout box, shared by pages and custom templates. */
export const boxSchema = z.object({
  id: z.string().min(1).max(64),
  kind: z.enum(["text", "image", "shape"]),
  x: z.number().min(-20).max(240),
  y: z.number().min(-20).max(320),
  w: z.number().min(1).max(260),
  h: z.number().min(1).max(340),
  rotate: z.number().min(-180).max(180).optional(),
  z: z.number().int().min(-100).max(1000).optional(),
  text: z.string().max(20000).optional(),
  fontSize: z.number().min(4).max(200).optional(),
  font: z.enum(["body", "heading"]).optional(),
  bold: z.boolean().optional(),
  color: z.string().max(32).optional(),
  align: z.enum(["left", "center", "right"]).optional(),
  src: z.string().max(2000).optional(),
  fill: z.string().max(32).optional(),
  radius: z.number().min(0).max(100).optional(),
  columns: z.number().int().min(1).max(3).optional(),
  slot: z.enum(SLOT_KEYS).optional(),
});
