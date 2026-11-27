import { smmLiveRouter } from "./smm-live.router"
import { smmRouter } from "./smm.router"
import { adminSmmRouter } from "./admin-smm.router"
import { marketplacePresentationRouter } from "./marketplace-presentation.router"
import { adminMarketplaceCatalogRouter } from "./marketplace-admin-catalog.router"
import { marketplaceSafetyRouter, adminMarketplaceSafetyRouter } from "./marketplace-safety.router"
import { marketplaceInboxRouter } from "./marketplace-inbox.router"
import { adminMarketplaceRankingRouter } from "./marketplace-ranking.router"
import { communityPublicRouter, communityRouter, communityModerationRouter, adminCommunityRouter } from "./community.router"
import { marketplaceStorefrontRouter } from "./marketplace-storefront.router"
import { marketplaceV4Router, adminMarketplaceV4Router } from "./marketplace-v4.router"
import { marketplaceFlashRouter, adminMarketplaceFlashRouter } from "./marketplace-flash.router"
import { marketplacePromotionsRouter, adminMarketplacePromotionsRouter } from "./marketplace-promotions.router"
import { marketplaceBundlesRouter } from "./marketplace-bundles.router"
import { adminMarketplaceRiskRouter, sellerMarketplaceRiskRouter } from "./marketplace-risk.router"
import { marketplaceAnalyticsRouter } from "./marketplace-analytics.router"
import { marketplaceVouchersRouter } from "./marketplace-vouchers.router"
import { marketplaceExtensionsRouter, adminMarketplaceExtensionsRouter } from "./marketplace-extensions.router"
import { marketplaceConfigRouter, adminMarketplaceConfigRouter } from "./marketplace-config.router"
import { marketplaceTrustRouter, adminMarketplaceTrustRouter } from "./marketplace-trust.router"
import { marketplaceCartRouter } from "./marketplace-cart.router"
import { marketplaceFinanceRouter, adminMarketplaceFinanceRouter } from "./marketplace-finance.router"
import { adminMarketplaceOrdersRouter } from "./marketplace-admin-orders.router"
import { adminMarketplaceApiRouter } from "./marketplace-admin-api.router"
import { marketplaceRouter } from "./marketplace.router"
import { marketplaceSellerRouter, adminMarketplaceSellerRouter } from "./marketplace-seller.router"
import { marketplaceSellerProductsRouter } from "./marketplace-seller-products.router"
import { createTRPCRouter } from "../init"
import { authRouter } from "./auth.router"
import { dashboardRouter } from "./dashboard.router"
import { productRouter } from "./product.router"
import { orderRouter } from "./order.router"
import { domainRouter } from "./domain.router"
import { cronjobRouter } from "./cronjob.router"
import { logoRouter } from "./logo.router"
import { serviceRouter } from "./service.router"
import { profileRouter } from "./profile.router"
import { profileLinkRouter } from "./profile-link.router"
import { depositRouter } from "./deposit.router"
import { cardRouter } from "./card.router"
import { affiliateRouter } from "./affiliate.router"
import { ticketRouter } from "./ticket.router"
import { postRouter } from "./post.router"
import { publicRouter } from "./public.router"
import { adminRouter } from "./admin.router"
import { adminProductRouter } from "./admin-product.router"
import { adminPostRouter } from "./admin-post.router"
import { adminDomainRouter } from "./admin-domain.router"
import { adminCronjobRouter } from "./admin-cronjob.router"
import { adminLogoRouter } from "./admin-logo.router"
import { adminUserRouter } from "./admin-user.router"
import { adminDepositRouter } from "./admin-deposit.router"
import { adminAffiliateRouter } from "./admin-affiliate.router"
import { adminCouponRouter } from "./admin-coupon.router"
import { adminTicketRouter } from "./admin-ticket.router"
import { adminWebsiteRouter } from "./admin-website.router"
import { adminServiceOrdersRouter } from "./admin-service-orders.router"
import { adminServiceCatalogRouter } from "./admin-service-catalog.router"
import { adminProviderConfigRouter } from "./admin-provider-config.router"
import { adminIpBlockRouter } from "./admin-ip-block.router"
import { adminExtensionsRouter } from "./admin-extensions.router"
import { adminStaticPageRouter } from "./admin-static-page.router"
import { adminSeoRouter } from "./admin-seo.router"
import { apiKeyRouter } from "./api-key.router"
import { rewardsRouter } from "./rewards.router"
import { adminRewardsRouter } from "./admin-rewards.router"
import { adminCampaignRouter } from "./admin-campaign.router"
import { notificationRouter } from "./notification.router"
import { adminNotificationRouter } from "./admin-notification.router"
import { adminRedisRouter } from "./admin-redis.router"
import { aiRouter, adminAiRouter } from "./ai.router"
import { setupRouter } from "./setup.router"
import { passkeyRouter } from "./passkey.router"
import { hostingRouter } from "./hosting.router"
import { adminHostingRouter } from "./admin-hosting.router"
import { adminVpsRouter } from "./admin-vps.router"
import { proxyRouter } from "./proxy.router"
import { adminProxyRouter } from "./admin-proxy.router"

export const appRouter = createTRPCRouter({
  smm: smmRouter,
  smmLive: smmLiveRouter,
  adminSmm: adminSmmRouter,
  marketplacePresentation: marketplacePresentationRouter,
  adminMarketplaceCatalog: adminMarketplaceCatalogRouter,
  marketplaceInbox: marketplaceInboxRouter,
  communityPublic: communityPublicRouter,
  community: communityRouter,
  communityModeration: communityModerationRouter,
  adminCommunity: adminCommunityRouter,
  adminMarketplaceRanking: adminMarketplaceRankingRouter,
  marketplaceStorefront: marketplaceStorefrontRouter,
  marketplaceV4: marketplaceV4Router,
  adminMarketplaceV4: adminMarketplaceV4Router,
  marketplaceFlash: marketplaceFlashRouter,
  adminMarketplaceFlash: adminMarketplaceFlashRouter,
  marketplacePromotions: marketplacePromotionsRouter,
  adminMarketplacePromotions: adminMarketplacePromotionsRouter,
  marketplaceBundles: marketplaceBundlesRouter,
  marketplaceExtensions: marketplaceExtensionsRouter,
  adminMarketplaceExtensions: adminMarketplaceExtensionsRouter,
  marketplaceConfig: marketplaceConfigRouter,
  adminMarketplaceConfig: adminMarketplaceConfigRouter,
  marketplace: marketplaceRouter,
  marketplaceSafety: marketplaceSafetyRouter,
  adminMarketplaceSafety: adminMarketplaceSafetyRouter,
  marketplaceTrust: marketplaceTrustRouter,
  adminMarketplaceTrust: adminMarketplaceTrustRouter,
  marketplaceCart: marketplaceCartRouter,
  marketplaceVouchers: marketplaceVouchersRouter,
  marketplaceAnalytics: marketplaceAnalyticsRouter,
  marketplaceFinance: marketplaceFinanceRouter,
  adminMarketplaceFinance: adminMarketplaceFinanceRouter,
  marketplaceSeller: marketplaceSellerRouter,
  marketplaceSellerProducts: marketplaceSellerProductsRouter,
  adminMarketplaceSeller: adminMarketplaceSellerRouter,
  adminMarketplaceApi: adminMarketplaceApiRouter,
  adminMarketplaceOrders: adminMarketplaceOrdersRouter,
  adminMarketplaceRisk: adminMarketplaceRiskRouter,
  sellerMarketplaceRisk: sellerMarketplaceRiskRouter,
  auth: authRouter,
  dashboard: dashboardRouter,
  product: productRouter,
  order: orderRouter,
  domain: domainRouter,
  cronjob: cronjobRouter,
  logo: logoRouter,
  service: serviceRouter,
  profile: profileRouter,
  profileLink: profileLinkRouter,
  deposit: depositRouter,
  card: cardRouter,
  affiliate: affiliateRouter,
  ticket: ticketRouter,
  post: postRouter,
  public: publicRouter,
  apiKey: apiKeyRouter,
  passkey: passkeyRouter,
  hosting: hostingRouter,
  rewards: rewardsRouter,
  notification: notificationRouter,
  admin: adminRouter,
  adminProduct: adminProductRouter,
  adminPost: adminPostRouter,
  adminDomain: adminDomainRouter,
  adminCronjob: adminCronjobRouter,
  adminLogo: adminLogoRouter,
  adminUser: adminUserRouter,
  adminDeposit: adminDepositRouter,
  adminAffiliate: adminAffiliateRouter,
  adminCoupon: adminCouponRouter,
  adminTicket: adminTicketRouter,
  adminWebsite: adminWebsiteRouter,
  adminHosting: adminHostingRouter,
  adminVps: adminVpsRouter,
  proxy: proxyRouter,
  adminProxy: adminProxyRouter,
  adminServiceOrders: adminServiceOrdersRouter,
  adminServiceCatalog: adminServiceCatalogRouter,
  adminProviderConfig: adminProviderConfigRouter,
  adminIpBlock: adminIpBlockRouter,
  adminExtensions: adminExtensionsRouter,
  adminStaticPage: adminStaticPageRouter,
  adminSeo: adminSeoRouter,
  adminRewards: adminRewardsRouter,
  adminCampaign: adminCampaignRouter,
  adminNotification: adminNotificationRouter,
  adminRedis: adminRedisRouter,
  ai: aiRouter,
  adminAi: adminAiRouter,
  setup: setupRouter,
})

export type AppRouter = typeof appRouter
