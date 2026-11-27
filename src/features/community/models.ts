import { Schema, type Document, type Types } from "mongoose"
import { registerModel } from "@/lib/register-model"
/** Tùy chọn toàn cục của diễn đàn; Community mặc định tắt khi chưa cấu hình. */
export interface IForumSettings extends Document {
  key: string
  enabled: boolean
  postingEnabled: boolean
  approvalForNewUsers: boolean
  minimumAccountAgeHours: number
  maxTopicsPerDay: number
  maxRepliesPerDay: number
  allowImages: boolean
  allowMarketplaceLinks: boolean
  updatedBy?: Types.ObjectId
}
const settings = new Schema<IForumSettings>({
  key: { type: String, unique: true, default: "global" }, enabled: { type: Boolean, default: false },
  postingEnabled: { type: Boolean, default: false }, approvalForNewUsers: { type: Boolean, default: true },
  minimumAccountAgeHours: { type: Number, default: 24, min: 0, max: 720 },
  maxTopicsPerDay: { type: Number, default: 5, min: 1, max: 50 },
  maxRepliesPerDay: { type: Number, default: 30, min: 1, max: 200 },
  allowImages: { type: Boolean, default: false }, allowMarketplaceLinks: { type: Boolean, default: true },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
}, { timestamps: true, versionKey: false })
export const ForumSettings = registerModel<IForumSettings>("VNHostForumSettings", settings)
/** Chuyên mục và quyền đăng bài, riêng biệt với quyền quản lý tài chính. */
export interface IForumCategory extends Document {
  slug: string
  name: string
  description: string
  order: number
  enabled: boolean
  writeAccess: "MEMBER" | "MODERATOR" | "ADMIN"
  createdAt: Date
  updatedAt: Date
}
const category = new Schema<IForumCategory>({ slug: { type: String, required: true, unique: true, maxlength: 65 }, name: { type: String,
  required: true, maxlength: 90 }, description: { type: String, default: "", maxlength: 400 }, order: { type: Number, default: 0 },
  enabled: { type: Boolean, default: true }, writeAccess: { type: String, enum: ["MEMBER", "MODERATOR", "ADMIN"], default: "MEMBER" } },
  { timestamps: true, versionKey: false })
category.index({ enabled: 1, order: 1 })
export const ForumCategory = registerModel<IForumCategory>("VNHostForumCategory", category)
export type ForumContentStatus = "PUBLISHED" | "PENDING" | "HIDDEN" | "REMOVED"
/** Chủ đề, bản sửa và liên kết Marketplace dùng cho trang công khai. */
export interface IForumTopic extends Document {
  categoryId: Types.ObjectId
  authorId: Types.ObjectId
  slug: string
  title: string
  body: string
  tags: string[]
  type: "DISCUSSION" | "QUESTION" | "KNOWLEDGE"
  status: ForumContentStatus
  pinned: boolean
  locked: boolean
  acceptedPostId?: Types.ObjectId
  productId?: Types.ObjectId
  storeId?: Types.ObjectId
  viewCount: number
  replyCount: number
  likeCount: number
  lastActivityAt: Date
  publishAt?: Date
  imageUrls: string[]
  revision: number
  revisions: Array<{
    editedAt: Date
    editorId: Types.ObjectId
    title: string
    body: string
  }>
  createdAt: Date
  updatedAt: Date
}
const revision = { _id: false, editedAt: Date, editorId: Schema.Types.ObjectId, title: String, body: String }
const topic = new Schema<IForumTopic>({
  categoryId: { type: Schema.Types.ObjectId, ref: "VNHostForumCategory", required: true, index: true },
  authorId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  slug: { type: String, required: true, maxlength: 180 }, title: { type: String, required: true, maxlength: 180 },
  body: { type: String, required: true, maxlength: 15000 }, tags: { type: [String], default: [] },
  type: { type: String, enum: ["DISCUSSION", "QUESTION", "KNOWLEDGE"], default: "DISCUSSION" },
  status: { type: String, enum: ["PUBLISHED", "PENDING", "HIDDEN", "REMOVED"], default: "PENDING", index: true },
  pinned: { type: Boolean, default: false }, locked: { type: Boolean, default: false },
  acceptedPostId: { type: Schema.Types.ObjectId }, productId: { type: Schema.Types.ObjectId, ref: "MarketplaceProduct" },
  storeId: { type: Schema.Types.ObjectId, ref: "MarketplaceStore" }, viewCount: { type: Number, default: 0, min: 0 },
  replyCount: { type: Number, default: 0, min: 0 }, likeCount: { type: Number, default: 0, min: 0 },
  lastActivityAt: { type: Date, default: Date.now }, publishAt: Date,
  imageUrls: { type: [String], default: [] }, revision: { type: Number, default: 1 }, revisions: { type: [revision], default: [] },
}, { timestamps: true, versionKey: false })
topic.index({ slug: 1 }, { unique: true })
topic.index({ categoryId: 1, status: 1, pinned: -1, lastActivityAt: -1 })
topic.index({ status: 1, type: 1, lastActivityAt: -1 })
topic.index({ productId: 1, status: 1, lastActivityAt: -1 })
topic.index({ title: "text", body: "text", tags: "text" })
export const ForumTopic = registerModel<IForumTopic>("VNHostForumTopic", topic)
export interface IForumPost extends Document {
  topicId: Types.ObjectId
  authorId: Types.ObjectId
  body: string
  imageUrls: string[]
  status: ForumContentStatus
  likeCount: number
  revision: number
  revisions: Array<{
    editedAt: Date
    editorId: Types.ObjectId
    body: string
  }>
  createdAt: Date
  updatedAt: Date
}
const post = new Schema<IForumPost>({ topicId: { type: Schema.Types.ObjectId, ref: "VNHostForumTopic", required: true, index: true },
  authorId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true }, body: { type: String, required: true,
  maxlength: 7000 }, imageUrls: { type: [String], default: [] }, status: { type: String, enum: ["PUBLISHED", "PENDING", "HIDDEN",
  "REMOVED"], default: "PUBLISHED" }, likeCount: { type: Number, default: 0, min: 0 }, revision: { type: Number, default: 1 },
  revisions: { type: [{ _id: false, editedAt: Date, editorId: Schema.Types.ObjectId, body: String }], default: [] } }, { timestamps: true,
  versionKey: false })
post.index({ topicId: 1, status: 1, createdAt: 1 })
export const ForumPost = registerModel<IForumPost>("VNHostForumPost", post)
const reaction = new Schema({ userId: { type: Schema.Types.ObjectId, required: true }, targetType: { type: String, enum: ["TOPIC",
  "POST"], required: true }, targetId: { type: Schema.Types.ObjectId, required: true }, createdAt: { type: Date, default: Date.now } },
  { versionKey: false })
reaction.index({ userId: 1, targetType: 1, targetId: 1 }, { unique: true })
export const ForumReaction = registerModel("VNHostForumReaction", reaction)

/** Typed metadata models: untyped models make findOne().lean() appear as an array union. */
export interface IForumSubscription { userId: Types.ObjectId; topicId: Types.ObjectId; saved: boolean; following: boolean }
export interface IForumReport { reporterId: Types.ObjectId; targetType: "TOPIC" | "POST"; targetId: Types.ObjectId; reason: string; status: "OPEN" | "RESOLVED" | "DISMISSED"; moderatorNote: string; resolvedBy?: Types.ObjectId; createdAt: Date }
export interface IForumModerator { userId: Types.ObjectId; categoryIds: Types.ObjectId[]; active: boolean; grantedBy: Types.ObjectId }
const subscription = new Schema<IForumSubscription>({ userId: { type: Schema.Types.ObjectId, required: true }, topicId: { type: Schema.Types.ObjectId,
  required: true }, saved: { type: Boolean, default: false }, following: { type: Boolean, default: false } }, { timestamps: true, versionKey: false })
subscription.index({ userId: 1, topicId: 1 }, { unique: true })
subscription.index({ topicId: 1, following: 1 })
export const ForumSubscription = registerModel<IForumSubscription>("VNHostForumSubscription", subscription)
const report = new Schema<IForumReport>({ reporterId: { type: Schema.Types.ObjectId, required: true }, targetType: { type: String, enum: ["TOPIC",
  "POST"], required: true }, targetId: { type: Schema.Types.ObjectId, required: true }, reason: { type: String, required: true,
  maxlength: 1000 }, status: { type: String, enum: ["OPEN", "RESOLVED", "DISMISSED"], default: "OPEN" },
  resolvedBy: Schema.Types.ObjectId, moderatorNote: { type: String, default: "", maxlength: 1000 } }, { timestamps: true, versionKey: false })
report.index({ reporterId: 1, targetType: 1, targetId: 1, status: 1 }, { unique: true, partialFilterExpression: { status: "OPEN" } })
report.index({ status: 1, createdAt: -1 })
export const ForumReport = registerModel<IForumReport>("VNHostForumReport", report)
const role = new Schema<IForumModerator>({ userId: { type: Schema.Types.ObjectId, required: true, unique: true },
  categoryIds: { type: [Schema.Types.ObjectId], default: [] }, active: { type: Boolean, default: true },
  grantedBy: { type: Schema.Types.ObjectId, required: true } }, { timestamps: true, versionKey: false })
export const ForumModerator = registerModel<IForumModerator>("VNHostForumModerator", role)
const audit = new Schema({ actorId: { type: Schema.Types.ObjectId, required: true }, action: { type: String, required: true,
  maxlength: 80 }, targetType: { type: String, required: true, maxlength: 50 }, targetId: { type: Schema.Types.ObjectId },
  note: { type: String, default: "", maxlength: 1000 }, before: { type: Schema.Types.Mixed }, after: { type: Schema.Types.Mixed } },
  { timestamps: true, versionKey: false })
audit.index({ createdAt: -1 })
export const ForumAudit = registerModel("VNHostForumAudit", audit)
const attachment = new Schema({ ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true }, url: { type: String,
  required: true, maxlength: 1024 }, storageKey: { type: String, required: true, maxlength: 220 }, mime: { type: String,
  enum: ["image/png", "image/jpeg", "image/webp"], required: true }, size: { type: Number, required: true, min: 8, max: 524288 },
  status: { type: String, enum: ["STAGED", "PUBLISHED"], default: "STAGED" }, attachedTo: { type: Schema.Types.ObjectId },
  createdAt: { type: Date, default: Date.now } }, { versionKey: false })
attachment.index({ ownerId: 1, status: 1, createdAt: -1 })
export const ForumAttachment = registerModel("VNHostForumAttachment", attachment)
