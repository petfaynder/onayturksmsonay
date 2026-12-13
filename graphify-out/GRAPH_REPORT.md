# Graph Report - mobilonay  (2026-12-13)

## Corpus Check
- 214 files · ~172,098 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 976 nodes · 2056 edges · 94 communities (82 shown, 12 thin omitted)
- Extraction: 80% EXTRACTED · 20% INFERRED · 0% AMBIGUOUS · INFERRED: 410 edges (avg confidence: 0.82)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `1e841922`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- [[_COMMUNITY_Community 0|Community 0]]
- [[_COMMUNITY_Community 1|Community 1]]
- [[_COMMUNITY_Community 2|Community 2]]
- [[_COMMUNITY_Community 3|Community 3]]
- [[_COMMUNITY_Community 4|Community 4]]
- [[_COMMUNITY_Community 5|Community 5]]
- [[_COMMUNITY_Community 6|Community 6]]
- [[_COMMUNITY_Community 7|Community 7]]
- [[_COMMUNITY_Community 8|Community 8]]
- [[_COMMUNITY_Community 9|Community 9]]
- [[_COMMUNITY_Community 10|Community 10]]
- [[_COMMUNITY_Community 11|Community 11]]
- [[_COMMUNITY_Community 12|Community 12]]
- [[_COMMUNITY_Community 13|Community 13]]
- [[_COMMUNITY_Community 14|Community 14]]
- [[_COMMUNITY_Community 15|Community 15]]
- [[_COMMUNITY_Community 16|Community 16]]
- [[_COMMUNITY_Community 17|Community 17]]
- [[_COMMUNITY_Community 18|Community 18]]
- [[_COMMUNITY_Community 19|Community 19]]
- [[_COMMUNITY_Community 20|Community 20]]
- [[_COMMUNITY_Community 21|Community 21]]
- [[_COMMUNITY_Community 22|Community 22]]
- [[_COMMUNITY_Community 23|Community 23]]
- [[_COMMUNITY_Community 24|Community 24]]
- [[_COMMUNITY_Community 25|Community 25]]
- [[_COMMUNITY_Community 26|Community 26]]
- [[_COMMUNITY_Community 27|Community 27]]
- [[_COMMUNITY_Community 28|Community 28]]
- [[_COMMUNITY_Community 29|Community 29]]
- [[_COMMUNITY_Community 30|Community 30]]
- [[_COMMUNITY_Community 31|Community 31]]
- [[_COMMUNITY_Community 32|Community 32]]
- [[_COMMUNITY_Community 33|Community 33]]
- [[_COMMUNITY_Community 34|Community 34]]
- [[_COMMUNITY_Community 35|Community 35]]
- [[_COMMUNITY_Community 36|Community 36]]
- [[_COMMUNITY_Community 37|Community 37]]
- [[_COMMUNITY_Community 38|Community 38]]
- [[_COMMUNITY_Community 39|Community 39]]
- [[_COMMUNITY_Community 40|Community 40]]
- [[_COMMUNITY_Community 41|Community 41]]
- [[_COMMUNITY_Community 42|Community 42]]
- [[_COMMUNITY_Community 43|Community 43]]
- [[_COMMUNITY_Community 44|Community 44]]
- [[_COMMUNITY_Community 45|Community 45]]
- [[_COMMUNITY_Community 48|Community 48]]
- [[_COMMUNITY_Community 49|Community 49]]
- [[_COMMUNITY_Community 50|Community 50]]
- [[_COMMUNITY_Community 51|Community 51]]
- [[_COMMUNITY_Community 52|Community 52]]
- [[_COMMUNITY_Community 53|Community 53]]
- [[_COMMUNITY_Community 55|Community 55]]
- [[_COMMUNITY_Community 56|Community 56]]
- [[_COMMUNITY_Community 63|Community 63]]
- [[_COMMUNITY_Community 64|Community 64]]
- [[_COMMUNITY_Community 65|Community 65]]
- [[_COMMUNITY_Community 66|Community 66]]
- [[_COMMUNITY_Community 87|Community 87]]
- [[_COMMUNITY_Community 88|Community 88]]
- [[_COMMUNITY_Community 89|Community 89]]
- [[_COMMUNITY_Community 93|Community 93]]

## God Nodes (most connected - your core abstractions)
1. `auth() NextAuth Session Resolver` - 55 edges
2. `getSiteBaseUrl()` - 47 edges
3. `useLanguage()` - 43 edges
4. `getSystemSetting()` - 43 edges
5. `POST()` - 33 edges
6. `HeroSmsProvider` - 32 edges
7. `getBrandName()` - 30 edges
8. `publishDailyAutonomousGuide()` - 30 edges
9. `runAmuraAI()` - 29 edges
10. `buildServiceSeoSlug()` - 27 edges

## Surprising Connections (you probably didn't know these)
- `BalancePage()` --shares_data_with--> `Prisma SystemSetting Model`  [INFERRED]
  app/(dashboard)/balance/page.tsx → onaytr-saas/prisma/schema.prisma
- `createAuditLog()` --shares_data_with--> `Prisma AuditLog Model (Admin Action Trail)`  [INFERRED]
  lib/audit.ts → onaytr-saas/prisma/schema.prisma
- `PATCH()` --calls--> `createAuditLog()`  [INFERRED]
  app/api/admin/users/route.ts → lib/audit.ts
- `POST()` --calls--> `getSystemSetting()`  [INFERRED]
  app/api/payment/oxapay/route.ts → lib/settings.ts
- `POST()` --calls--> `getSystemSetting()`  [INFERRED]
  app/api/payment/paytr/route.ts → lib/settings.ts

## Hyperedges (group relationships)
- **Multi-Provider Pricing & Margin Calculation Pipeline (5Sim + HeroSMS + ECCEngine)** — admin_service_detail_page, admin_page_admindashboard, settingsform_component, ecc_eccengine, fivesim_fivesimprovider, herosms_herosmsprovider, prisma_service, prisma_country [EXTRACTED 1.00]
- **Multi-Gateway Balance Deposit Flow (PayTR, Shopier, Oxapay & Promo Coupons)** — balance_page_balancepage, balanceclient_component, balanceclient_applycoupon, balanceclient_handlepayment, api_coupon_post, api_payment_paytr_post, api_payment_shopier_post, api_payment_oxapay_post [EXTRACTED 1.00]
- **SMS Order Acquisition, Polling & Lifecycle Management (Activation & Rental)** — dashboard_page_dashboard, numbers_page_numberspage, rent_page_rentpage, api_orders_buy_post, api_orders_rent_post, api_orders_check_get, api_orders_cancel_post, api_orders_finish_post, api_orders_resend_post [EXTRACTED 1.00]
- **Admin Catalog Sync & Multi-Provider Margin Governance Pipeline** — app_api_admin_sync_route_ts, app_api_admin_services_route_ts, app_api_admin_countries_route_ts, app_api_admin_bulk_price_route_ts, prisma_service_model, prisma_country_model [INFERRED 0.95]
- **User Registration, Turnstile Verification, Referral Linking & Signup Bonus Pipeline** — app_api_auth_register_route_ts, app_api_auth_turnstile_key_route_ts, turnstile_verifyturnstiletoken, settings_getsystemsetting, lib_referral_generatereferralcode, lib_webhook_sendwebhooknotification [EXTRACTED 1.00]
- **Admin User Governance, Audit Trail & CSV Export Subsystem** — app_admin_users_page_tsx, app_admin_users_id_page_tsx, app_api_admin_users_route_ts, app_api_admin_audit_route_ts, app_api_admin_export_route_ts, lib_audit_createauditlog, prisma_auditlog_model [INFERRED 0.95]
- **SMS Verification & Rental Order Lifecycle Pipeline** — app_api_orders_buy_route_ts, app_api_orders_rent_route_ts, app_api_orders_check_route_ts, app_api_orders_resend_route_ts, app_api_orders_finish_route_ts, app_api_orders_cancel_route_ts, app_api_cron_expire_orders_route_ts, app_api_orders_route_ts [EXTRACTED 1.00]
- **Multi-Gateway Balance Deposit & Webhook Settlement Subsystem (PayTR, Shopier, Oxapay)** — app_api_payment_paytr_route_ts, app_api_payment_paytr_callback_route_ts, app_api_payment_shopier_route_ts, app_api_payment_shopier_callback_route_ts, app_api_payment_oxapay_route_ts, app_api_payment_oxapay_callback_route_ts, schema_prisma_user, schema_prisma_transaction [EXTRACTED 1.00]
- **ECC Tier-Aware Pricing & Provider Health Telemetry Feedback Loop** — app_api_pricing_route_ts, app_api_pricing_rent_route_ts, app_api_orders_buy_route_ts, app_api_recommendations_route_ts, app_api_success_rate_route_ts, lib_ecc_eccengine, schema_prisma_providerhealthlog [INFERRED 0.95]
- **Public Developer API v1 Surface (Bearer apiToken Auth)** — app_api_v1_balance_route_ts, app_api_v1_buy_route_ts, app_api_v1_cancel_route_ts, app_api_v1_check_route_ts, app_api_v1_finish_route_ts, app_api_v1_pricing_route_ts, app_api_v1_services_route_ts, lib_apiauth_authenticateapirequest, app_api_user_settings_route_ts [EXTRACTED 1.00]
- **Turnstile-Protected Public Auth & Contact Forms** — app_auth_login_page_tsx, app_auth_register_page_tsx, app_auth_forgot_password_page_tsx, app_contact_page_tsx, components_turnstilewidget_turnstilewidget [EXTRACTED 1.00]
- **Turkish SEO Route Aliases Re-Exporting Canonical Legal/Info Pages** — app_gizlilikpolitikasi_page_tsx, app_privacy_page_tsx, app_hakkimizda_page_tsx, app_about_page_tsx, app_iade_politikasi_page_tsx, app_refund_page_tsx [EXTRACTED 1.00]
- **Background Expired Order Refund & Completion Pipeline** — instrumentation_register, expiry_startexpirycron, expiry_expireorders, schema_prisma_order, schema_prisma_user, schema_prisma_transaction, 5sim_fivesimprovider, herosms_herosmsprovider, referral_processreferralcommission [EXTRACTED 1.00]
- **Developer API Token & Webhook Management Ecosystem** — developerclient_component, route_api_user_settings, route_api_user_settings_test_webhook, route_api_v1_public, apiauth_authenticateapirequest, schema_prisma_user [INFERRED 0.95]
- **Dual-Surface Route-Aware UI Shell (Public Marketing vs User Dashboard)** — decision_log_route_separation, decision_log_dashboard_intactness, navbar_component, dashboardheader_component, meshbackground_component, footer_component, themeprovider_context, languageprovider_context [INFERRED 0.95]

## Communities (94 total, 12 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.06
Nodes (79): drainAiTrace(), resetAiTrace(), sanitizeClientReportSecrets(), robots(), buildServiceSeoSlug(), getEnvSiteUrl(), getSiteBaseUrl(), NumaraKiralamaLayout() (+71 more)

### Community 1 - "Community 1"
Cohesion: 0.09
Nodes (49): extractJsonFromAiText(), runAmuraAI(), POST(), callLiteLlmEmbedding(), hasDegenerateRepetitionLoop(), indexContentNow(), checkAmuraSeoCompliance(), computeTextBigramSimilarity() (+41 more)

### Community 2 - "Community 2"
Cohesion: 0.07
Nodes (32): PrintReportButton(), generateMetadata(), ensureInitialBlogsSeeded(), getNativeBlogCategories(), getNativeBlogPostBySlug(), getNativeBlogPosts(), renderBlogHtmlWithServiceCards(), seedInitialBlogsInner() (+24 more)

### Community 3 - "Community 3"
Cohesion: 0.12
Nodes (36): ensureDefaultGovernanceSeeded(), archiveNonExecutableResearchMemories(), deleteAmuraRule(), ensureAmuraAiSchema(), findSimilarContent(), formatVectorLiteral(), getContentEmbeddingHashes(), getFallbackRulesFromMySql() (+28 more)

### Community 4 - "Community 4"
Cohesion: 0.07
Nodes (19): DELETE(), GET(), getUser(), POST(), TurnstileWidget(), generateReferralCode(), isPrivateOrReservedIp(), validateSafeExternalWebhookUrl() (+11 more)

### Community 5 - "Community 5"
Cohesion: 0.09
Nodes (20): GET(), POST(), POST(), GET(), GET(), POST(), authenticateApiRequest(), processReferralCommission() (+12 more)

### Community 6 - "Community 6"
Cohesion: 0.09
Nodes (27): AdminAuditPage (Paginated Audit Log Viewer), AdminCountriesPage (Country Activation & 5Sim/HeroSMS Margins), AdminLayout(), AdminOrdersPage (Order Profit Analytics & SMS Log Table), AdminDashboard (Provider Balances, Auto-Blocked Routes & Analytics), AdminServiceDetailPage (Multi-Provider Live Pricing & Margin Breakdown), AdminServicesPage (Service Catalog & Margin Management), GET /api/admin/export (+19 more)

### Community 7 - "Community 7"
Cohesion: 0.16
Nodes (6): 3-Minute Minimum Cooldown Before Order Cancellation, Customer SMS Delivery Webhook URL, Dual NextAuth Session and X-Internal-Key V1 Auth Pattern, FiveSimProvider, Prisma Model: Order, Aggregate RENT Order SMS Messages as JSON Instead of Completing on First SMS

### Community 8 - "Community 8"
Cohesion: 0.14
Nodes (4): countryCallingCodes Map, HeroSMS Handler HTTP API (hero-sms.com), HeroSMS Country & Service Bidirectional Mappings, HeroSmsProvider

### Community 9 - "Community 9"
Cohesion: 0.19
Nodes (20): classifySource(), dfsBacklinks(), discoverContactEmails(), discoverFreeTurkishEditorialLeads(), domainMatches(), draftPitch(), extractDdgUrl(), getLinkOpportunities() (+12 more)

### Community 10 - "Community 10"
Cohesion: 0.11
Nodes (8): POST /api/orders/buy, handleRegenerateToken(), showAlert(), showConfirm(), handleBuy(), handleCancel(), handleFinishOrder(), handleResendSms()

### Community 11 - "Community 11"
Cohesion: 0.24
Nodes (8): 10-Minute Provider Failure Auto-Block Circuit Breaker (>=50% fail in >=3 tries), Upfront Balance Deduction with Multi-Provider Fallback & Delta Settlement, ECCEngine, In-Memory globalThis Raw & Role-Tier Pricing Cache, Prisma Model: ApiProvider, Prisma Model: Country, Prisma Model: Service, Number Rental (RENT) Multi-SMS Hosting Subsystem

### Community 12 - "Community 12"
Cohesion: 0.12
Nodes (5): LanguageProvider(), useLanguage(), PrivacyPage(), RefundPage(), TermsPage()

### Community 13 - "Community 13"
Cohesion: 0.24
Nodes (13): POST(), requireAdmin(), DELETE(), PATCH(), requireAdmin(), createAuditLog(), invalidateServerCache(), slugifyTr() (+5 more)

### Community 14 - "Community 14"
Cohesion: 0.17
Nodes (8): Prisma Ticket Model (OPEN, IN_PROGRESS, CLOSED), Prisma TicketReply Model, Prisma Ticket Model (Support Ticket & Status: OPEN, IN_PROGRESS, RESOLVED, CLOSED), Prisma TicketReply Model (Support Thread Messages, isAdmin Flag), fetchTickets(), handleSendReply(), handleUpdateStatus(), GET()

### Community 15 - "Community 15"
Cohesion: 0.17
Nodes (11): AdminUserDetailClient (Admin User Balance, Tier, Role, Ban, History Manager), AdminUserRow (Admin Users Table Row), PATCH /api/admin/users (Admin User Balance, Role, Tier, Ban & Token API), GET(), isAdmin(), RootLayout (GA4, Custom Scripts, Maintenance Gate, Providers), MaintenanceScreen (Non-Admin Maintenance Interstitial), Prisma Order Model (Virtual Number Purchase, Status, SellPrice, CostPrice) (+3 more)

### Community 16 - "Community 16"
Cohesion: 0.15
Nodes (16): GET/POST /api/favorites, GET /api/me, POST /api/orders/cancel, GET /api/orders/check, POST /api/orders/finish, GET /api/orders, POST /api/orders/resend, GET /api/pricing (+8 more)

### Community 17 - "Community 17"
Cohesion: 0.15
Nodes (16): AppLayoutWrapper (Public Navbar/Footer vs App Shell Switcher), DashboardHeader, Preserve Existing Dashboard Layout Intact, GitHub-Inspired Dark Aesthetic for Public Landing Page, Separate Landing (/) and Dashboard (/dashboard) Routes, UI Design Architecture Decision Log, Footer (Public Site Footer), LanguageProvider (+8 more)

### Community 18 - "Community 18"
Cohesion: 0.29
Nodes (14): buildClusterPlan(), classifyTopic(), ensureKeywordRow(), escHtml(), foldTr(), isNearDuplicateTopic(), loadStore(), planDailyBlog() (+6 more)

### Community 19 - "Community 19"
Cohesion: 0.24
Nodes (8): POST(), Oxapay Merchant REST API (api.oxapay.com), Shopier Payment Gateway (shopier-api), POST(), Prisma Model: SystemSetting, Prisma Model: Transaction, Prisma Model: User, POST()

### Community 20 - "Community 20"
Cohesion: 0.2
Nodes (8): generateMetadata(), BalancePage(), sendSystemEmail(), getSystemSetting(), updateUserTierAndSpend(), Prisma SystemSetting Model, VIP Tier Progression (BRONZE / SILVER / GOLD), GET()

### Community 21 - "Community 21"
Cohesion: 0.24
Nodes (9): getAdmin(), POST(), RootLayout generateMetadata (DB-Driven SEO Metadata), invalidateSettingsCache(), Prisma SystemSetting Model (Dynamic Key-Value Config Store), Bulk Price Default Margin Update Writes SystemSetting Without Calling invalidateSettingsCache, getSystemSetting (SystemSetting Reader), System Settings In-Memory TTL Cache (60s) (+1 more)

### Community 22 - "Community 22"
Cohesion: 0.18
Nodes (10): AdminCountryRow (Per-Country 5Sim/HeroSMS Margin & Status Editor), AdminServiceDetailClient (Provider Cost/Margin/Stock Comparison), AdminServiceRow (Single Service Margin & Status Row), AdminServicesList (Drag-and-Drop Service Ordering & Margin Table), PATCH /api/admin/countries (Admin Country Margin & Active Status API), PATCH /api/admin/services (Admin Service Margin, SortOrder & Status API), BulkCountryActions (Bulk Country Activation & Provider Margin Toolbar), BulkServiceActions (Bulk Service Activation & Provider Margin Toolbar) (+2 more)

### Community 23 - "Community 23"
Cohesion: 0.2
Nodes (4): async(), fmt(), fmtDur(), runAction()

### Community 26 - "Community 26"
Cohesion: 0.18
Nodes (5): CancelButton (3-Minute Cooldown SMS Order Cancel Button), KullanimKosullariPage (/kullanimkosullari Turkish Alias), 3-Minute Cooldown Before Allowing SMS Order Cancellation & Refund, RefundPage(), TermsPage()

### Community 27 - "Community 27"
Cohesion: 0.22
Nodes (10): API Route Per-IP Rate Limit Policy Table, findRateLimit(), isRateLimited(), middleware(), Skip Rate Limiting on /callback Routes for Payment Provider Webhooks, Walkthrough of Changes Document, Mock Proxy Purchase & Admin Proxy Management Subsystem, PayTR & Shopier HMAC Payment Callback Subsystem (+2 more)

### Community 28 - "Community 28"
Cohesion: 0.22
Nodes (6): AdminSidebar (Admin Navigation Menu), GET(), isAdmin(), NextAuth Configuration (Google OAuth, Credentials, Turnstile, TOTP 2FA), Prisma AuditLog Model (Admin Action Trail), Conditional Turnstile Check Skips Bot Verification When Token Is Omitted

### Community 29 - "Community 29"
Cohesion: 0.27
Nodes (5): handleAction(), handleBalanceSave(), showToast(), Admin Password Reset Hardcodes Default Password 123456 Without Forced Change, PATCH()

### Community 30 - "Community 30"
Cohesion: 0.22
Nodes (4): fetchOrders(), handleCancel(), getCountryName(), Multi-Language Mock Blog Fallback (TR/EN/AZ)

### Community 31 - "Community 31"
Cohesion: 0.2
Nodes (10): AdminCouponsPage (Promo & Discount Coupon CRUD UI), GET/POST/PATCH/DELETE /api/admin/coupons, POST /api/coupon, POST /api/payment/oxapay, POST /api/payment/paytr, POST /api/payment/shopier, BalanceClient.applyCoupon, BalanceClient (Deposit & Payment Method UI) (+2 more)

### Community 33 - "Community 33"
Cohesion: 0.5
Nodes (6): DELETE(), GET(), isAdmin(), PATCH(), POST(), Prisma Announcement Model (Title, Content, isActive)

### Community 35 - "Community 35"
Cohesion: 0.25
Nodes (8): AboutPage (Smart Routing, Physical SIM & KVKK Overview), createAuditLog(), PrismaClient Singleton, ECCEngine (USD/TRY Exchange Rate & Global Margin Engine), ECCEngine.getTierDiscount(), ECCEngine.getUsdToTryRate(), Open Exchange Rates API (open.er-api.com), Prisma Model: AuditLog

### Community 36 - "Community 36"
Cohesion: 0.25
Nodes (5): PayTR Get-Token REST API (paytr.com), POST(), Prisma Model: Coupon, Prisma Model: CouponUsage, Full User UUID in PayTR merchant_oid Prevents Lookup Collisions

### Community 37 - "Community 37"
Cohesion: 0.43
Nodes (4): handleCreateOrUpdate(), handleDelete(), load(), toggleActive()

### Community 39 - "Community 39"
Cohesion: 0.52
Nodes (6): DELETE(), GET(), isAdmin(), PATCH(), POST(), Prisma Coupon Model (Discount Code, Type, Value, MinAmount, MaxUses, ExpiresAt)

### Community 40 - "Community 40"
Cohesion: 0.52
Nodes (5): sendBalanceNotification(), sendSmsNotification(), sendTelegramMessage(), Telegram Bot HTTP API (api.telegram.org), POST()

### Community 42 - "Community 42"
Cohesion: 0.48
Nodes (7): LandingPage (/ Root Marketing Page & SMS Simulator), getCountryFlagCode (ISO Flag Icon Mapper), LanguageProvider / useLanguage (TR, EN, AZ Client i18n Context), NumaraKiralamaPage (/numara-kiralama Number Rental Landing), ProxySatinAlPage (/proxy-satin-al Mobile & Residential Proxy Landing), Client-Rendered Public Pages Missing Per-Route Metadata & JSON-LD Schema, ServicesPage (/services Public Live Pricing Catalog)

### Community 44 - "Community 44"
Cohesion: 0.4
Nodes (4): expireOrders(), startExpiryCron(), startAutonomousSeoCron(), register()

### Community 45 - "Community 45"
Cohesion: 0.47
Nodes (5): GET(), getUserId(), POST(), Prisma Model: UserFavorite, Prisma Model: UserRecentService

### Community 48 - "Community 48"
Cohesion: 0.4
Nodes (3): ThemeProvider(), useTheme(), DashboardLayout()

### Community 50 - "Community 50"
Cohesion: 0.4
Nodes (6): authenticateApiRequest(), DeveloperClient, ProfileSettingsClient, API Route: /api/user/settings, API Route: /api/user/settings/test-webhook, Public REST API v1 (/api/v1/*)

### Community 51 - "Community 51"
Cohesion: 0.33
Nodes (6): 8-Point Grid & AI Slop Avoidance Rationale, SMSAL SaaS Design System, Teal & Slate Glassmorphism UI Rationale, processReferralCommission(), ReferralCard, API Route: /api/referral

### Community 52 - "Community 52"
Cohesion: 0.4
Nodes (5): 5sim.net External REST API, FiveSimProvider, expireOrders(), startExpiryCron(), HeroSmsProvider (HeroSMS External SMS API Client)

### Community 53 - "Community 53"
Cohesion: 0.7
Nodes (4): deleteCoupon(), handleCreate(), load(), toggleActive()

### Community 55 - "Community 55"
Cohesion: 0.6
Nodes (3): fetchTickets(), handleCreateTicket(), handleSendReply()

### Community 56 - "Community 56"
Cohesion: 0.6
Nodes (3): getGoogleFaviconUrl(), getSrc(), getSimpleIconUrl()

### Community 63 - "Community 63"
Cohesion: 0.67
Nodes (3): Next.js Breaking Changes Agent Rules, CLAUDE.md Agent Rules Pointer, OnayTR SaaS Next.js Bootstrap README

### Community 64 - "Community 64"
Cohesion: 0.67
Nodes (3): POST /api/tickets/[id]/reply, GET/POST /api/tickets, SupportPage (Customer Ticket Thread & Creation UI)

### Community 65 - "Community 65"
Cohesion: 0.67
Nodes (3): AdminAnnouncementsPage (Announcement CRUD UI), GET/POST/PATCH/DELETE /api/admin/announcements, Prisma Announcement Model

### Community 66 - "Community 66"
Cohesion: 0.67
Nodes (3): API Route: /api/auth/turnstile-key, Cloudflare Turnstile Challenge Script, TurnstileWidget

## Knowledge Gaps
- **91 isolated node(s):** `CLAUDE.md Agent Rules Pointer`, `OnayTR SaaS Next.js Bootstrap README`, `AboutPage (Smart Routing, Physical SIM & KVKK Overview)`, `HeroSMS Country & Service Code Mappings`, `Prisma AuditLog Model` (+86 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **12 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `auth() NextAuth Session Resolver` connect `Community 25` to `Community 0`, `Community 1`, `Community 3`, `Community 4`, `Community 6`, `Community 7`, `Community 8`, `Community 11`, `Community 13`, `Community 14`, `Community 15`, `Community 19`, `Community 20`, `Community 21`, `Community 22`, `Community 24`, `Community 28`, `Community 29`, `Community 33`, `Community 36`, `Community 38`, `Community 39`, `Community 45`?**
  _High betweenness centrality (0.274) - this node is a cross-community bridge._
- **Why does `useLanguage()` connect `Community 12` to `Community 32`, `Community 2`, `Community 26`, `Community 4`, `Community 5`, `Community 41`, `Community 10`, `Community 43`, `Community 46`, `Community 47`, `Community 48`, `Community 55`, `Community 24`, `Community 57`, `Community 58`, `Community 59`, `Community 60`, `Community 30`?**
  _High betweenness centrality (0.172) - this node is a cross-community bridge._
- **Why does `getSystemSetting()` connect `Community 20` to `Community 0`, `Community 2`, `Community 3`, `Community 4`, `Community 36`, `Community 5`, `Community 7`, `Community 40`, `Community 19`, `Community 21`?**
  _High betweenness centrality (0.152) - this node is a cross-community bridge._
- **Are the 25 inferred relationships involving `getSiteBaseUrl()` (e.g. with `generateMetadata()` and `robots()`) actually correct?**
  _`getSiteBaseUrl()` has 25 INFERRED edges - model-reasoned connections that need verification._
- **Are the 7 inferred relationships involving `useLanguage()` (e.g. with `PrivacyPage()` and `RefundPage()`) actually correct?**
  _`useLanguage()` has 7 INFERRED edges - model-reasoned connections that need verification._
- **Are the 13 inferred relationships involving `getSystemSetting()` (e.g. with `generateMetadata()` and `BalancePage()`) actually correct?**
  _`getSystemSetting()` has 13 INFERRED edges - model-reasoned connections that need verification._
- **Are the 31 inferred relationships involving `POST()` (e.g. with `runDeepTechnicalSeoAudit()` and `runDailySeoShift()`) actually correct?**
  _`POST()` has 31 INFERRED edges - model-reasoned connections that need verification._