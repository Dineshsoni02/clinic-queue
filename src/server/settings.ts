import { z } from "zod";

const settingsSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  SESSION_SECRET: z.string().min(32),
  STAFF_PIN: z.string().regex(/^\d{6,}$/, "needs at least 6 digits"),
  PUBLIC_URL: z.url({ protocol: /^https?$/ }).optional(),
  CLINIC_FILE: z.string().default("clinic.json"),
});

export type Settings = z.infer<typeof settingsSchema>;

let settings: Settings | undefined;

export function getSettings(): Settings {
  if (settings) return settings;
  const result = settingsSchema.safeParse(process.env);
  if (!result.success) {
    throw new Error(
      `The settings are not complete. Run "npm run setup" or compare .env with .env.example.\n${z.prettifyError(result.error)}`,
    );
  }
  return (settings = result.data);
}
