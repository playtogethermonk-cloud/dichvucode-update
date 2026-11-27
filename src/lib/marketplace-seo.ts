import type { Metadata } from "next"
import { getPageSeo } from "@/lib/seo-config"

type SeoTokens = { name: string; shop?: string; category?: string }

function applyTokens(template: string | undefined, tokens: SeoTokens): string | undefined {
  return template?.replace(/\{(name|shop|category)\}/g, (_match, key: string) => {
    return tokens[key as keyof SeoTokens] ?? ""
  }).trim()
}

/**
 * The same PageSeo records edited at /adminPanel/seo drive marketplace entity
 * metadata. Tokens keep one admin template applicable to thousands of items.
 */
export async function getMarketplaceEntitySeo(
  key: "marketplace-product" | "marketplace-store",
  tokens: SeoTokens,
  canonical: string,
): Promise<Metadata> {
  const config = await getPageSeo(key)
  const title = applyTokens(typeof config.title === "string" ? config.title : undefined, tokens)
  const description = applyTokens(config.description || undefined, tokens)
  // getPageSeo creates OG/Twitter tags from the same admin override; synchronize
  // them with the expanded title/description without losing the configured image.
  return {
    ...config,
    title,
    description,
    alternates: { ...config.alternates, canonical },
    openGraph: { ...config.openGraph, title, description, url: canonical },
    twitter: { ...config.twitter, title, description },
  }
}
