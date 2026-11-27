import { connectDB } from "@/lib/db"
import { SmmMenuConfig } from "@/models/smm-menu-config.model"
import { defaultSmmMenu, upgradeLegacySmmMenu, validateSmmMenu, type SmmMenuPreferences } from "@/lib/smm/menu"
export async function getSmmMenu(): Promise<SmmMenuPreferences> {
  if (process.env.SMM_MENU_CONFIG_ENABLED !== "true") return defaultSmmMenu()
  await connectDB()
  const row = await SmmMenuConfig.findOne({ configKey: "smm-global" }).lean()
  try { return row ? upgradeLegacySmmMenu({ entries: row.entries as SmmMenuPreferences["entries"],
    accent: row.accent as SmmMenuPreferences["accent"] }) : defaultSmmMenu() }
  catch { return defaultSmmMenu() }
}
export async function saveSmmMenu(menu: SmmMenuPreferences, adminId: string) {
  if (process.env.SMM_MENU_CONFIG_ENABLED !== "true") throw new Error("SMM_MENU_CONFIG_DISABLED")
  const config = validateSmmMenu(menu)
  await connectDB()
  await SmmMenuConfig.findOneAndUpdate({ configKey: "smm-global" },
    { $set: { entries: config.entries, accent: config.accent, updatedBy: adminId } },
    { upsert: true, runValidators: true, new: true })
  return config
}
