import { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

export const MIGRATION_RUN_STATUSES = ["dry_run", "running", "completed", "failed", "rolled_back"] as const
export type MigrationRunStatus = (typeof MIGRATION_RUN_STATUSES)[number]

export interface IMigrationRun extends Document {
  batchId: string
  source: string
  status: MigrationRunStatus
  dryRun: boolean
  startedAt: Date
  finishedAt: Date | null
  counts: Record<string, number>
  errorMessages: string[]
  notes: string[]
  createdAt: Date
  updatedAt: Date
}

const migrationRunSchema = new Schema<IMigrationRun>(
  {
    batchId: { type: String, required: true, unique: true, trim: true },
    source: { type: String, required: true, trim: true },
    status: { type: String, enum: MIGRATION_RUN_STATUSES, required: true, index: true },
    dryRun: { type: Boolean, required: true },
    startedAt: { type: Date, required: true },
    finishedAt: { type: Date, default: null },
    counts: { type: Schema.Types.Mixed, default: {} },
    errorMessages: { type: [String], default: [] },
    notes: { type: [String], default: [] },
  },
  { timestamps: true, versionKey: false }
)

migrationRunSchema.index({ source: 1, createdAt: -1 })

export const MigrationRun = registerModel<IMigrationRun>("MigrationRun", migrationRunSchema)
