import { MarketStoreThread } from "../src/features/marketplace/storefront-messages"
import { MarketRankingConfig,MarketProductRanking } from "../src/features/marketplace/ranking-models"
import { ForumSettings,ForumCategory,ForumTopic,ForumPost,ForumReaction,ForumSubscription,ForumReport,ForumModerator,ForumAudit,ForumAttachment } from "../src/features/community/models"
import { MarketWholesale, MarketNegotiation, MarketStockReservation, MarketRecurringPlan, MarketRecurringRun, MarketMilestoneContract, MarketStockBatch, MarketPricingRule, MarketCategoryPolicy, MarketOperationAudit, MarketAutomationNotice, MarketProductCost, MarketQualityAlert } from "../src/features/marketplace/v4-models"
import { MarketFlashCampaign, MarketFlashBuyerUsage } from "../src/features/marketplace/flash-campaign-models"
import { MarketPremiumReminder } from "../src/features/marketplace/promotion-maintenance"
import { MarketAdEvent, MarketAdConversion, MarketFunnelEvent } from "../src/features/marketplace/promotion-analytics-models"
import { MarketPromotionRequest, MarketPromotionRates } from "../src/features/marketplace/promotion-models"
/** Run with production environment already loaded: npx tsx scripts/marketplace-create-indexes.ts */
import { connectDB } from "../src/lib/db"
import { SellerApplication, MarketStore, MarketProduct, MarketStock, MarketOrder } from "../src/features/marketplace/models"
import { MarketPostSettlementClaim } from "../src/features/marketplace/recovery-models"
import { MarketSellerBalance, MarketSettlement, MarketJournal, MarketWithdrawal, MarketSettings } from "../src/features/marketplace/finance-models"
import { MarketSupplier } from "../src/features/marketplace/supplier"
import { MarketSupplierMapping, MarketSupplierAttempt } from "../src/features/marketplace/supplier-purchase"
import { MarketProductView } from "../src/features/marketplace/analytics-models"
import { MarketAlertCursor, MarketAlertSent } from "../src/features/marketplace/search-alerts"
import { MarketVoucher, MarketVoucherRedemption } from "../src/features/marketplace/voucher-models"
import { MarketRiskCase } from "../src/features/marketplace/risk-case-models"
import { MarketBundle, MarketBundleRedemption } from "../src/features/marketplace/bundle-models"
import { MarketAffiliateCredit } from "../src/features/marketplace/affiliate-models"
import { MarketCartGroup } from "../src/features/marketplace/cart"
import { MarketReview, MarketReport, MarketReviewFlag } from "../src/features/marketplace/trust-models"
import { MarketWarranty, MarketDeliveryRevision, MarketOrderMessage, MarketOrderAttachment, MarketFavorite, MarketFollow, MarketSavedSearch, MarketRestockWatch, MarketProductQuestion, MarketStaff, MarketBuyerRequest, MarketQuote, MarketFeatureSettings, MarketFeatureAudit } from "../src/features/marketplace/extension-models"
async function main() {
  await connectDB()
  const models = [MarketRankingConfig,MarketProductRanking,ForumSettings,ForumCategory,ForumTopic,ForumPost,ForumReaction,ForumSubscription,ForumReport,ForumModerator,ForumAudit,ForumAttachment,MarketWholesale, MarketNegotiation, MarketStockReservation, MarketRecurringPlan, MarketRecurringRun, MarketMilestoneContract, MarketStockBatch, MarketPricingRule, MarketCategoryPolicy, MarketOperationAudit, MarketAutomationNotice, MarketProductCost, MarketQualityAlert, SellerApplication,MarketStore,MarketProduct,MarketStock,MarketOrder,
    MarketSellerBalance,MarketSettlement,MarketJournal,MarketWithdrawal,MarketSettings,MarketPostSettlementClaim,
    MarketSupplier,MarketSupplierMapping,MarketSupplierAttempt,MarketCartGroup,MarketVoucher,MarketVoucherRedemption,MarketPromotionRequest,MarketPromotionRates,MarketPremiumReminder,MarketAdEvent,MarketAdConversion,MarketFunnelEvent,MarketFlashCampaign,MarketFlashBuyerUsage,MarketAffiliateCredit,MarketBundle,MarketBundleRedemption,MarketRiskCase,MarketAlertCursor,MarketAlertSent,MarketProductView,MarketStoreThread,MarketReview,MarketReviewFlag,MarketReport,
    MarketWarranty,MarketDeliveryRevision,MarketOrderMessage,MarketOrderAttachment,MarketFavorite,MarketFollow,MarketSavedSearch,
    MarketRestockWatch,MarketProductQuestion,MarketStaff,MarketBuyerRequest,MarketQuote,MarketFeatureSettings,MarketFeatureAudit]
  for(const model of models) { await model.createIndexes(); console.log("Index ensured:",model.modelName) }
  console.log("Marketplace unique indexes ready. Verify no duplicates before first run.")
}
main().then(()=>process.exit(0)).catch(e=>{console.error("Marketplace index setup failed:",e.message);process.exit(1)})
