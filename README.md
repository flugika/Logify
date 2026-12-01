# Logify

```
Logify
├─ .github
│  └─ workflows
│     ├─ cd.yml
│     └─ ci.yml
├─ apps
│  └─ web
│     ├─ public
│     │  ├─ favicon
│     │  │  ├─ icon-dark.png
│     │  │  └─ icon-light.png
│     │  ├─ logo-full-on-dark.svg
│     │  ├─ logo-full-on-light.svg
│     │  ├─ logo-mark-on-dark.svg
│     │  └─ ...
│     ├─ scripts
│     │  ├─ check-db.mjs
│     │  ├─ check-embeds.mjs
│     │  ├─ clean-covers.mjs
│     │  ├─ security-audit.allow.json
│     │  ├─ security-audit.mjs
│     │  ├─ stripe-setup.mjs
│     │  └─ tree.mjs
│     ├─ src
│     │  ├─ app
│     │  │  ├─ [locale]
│     │  │  │  ├─ (auth)
│     │  │  │  │  ├─ forgot-password
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ login
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ reset-password
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  └─ signup
│     │  │  │  │     └─ page.tsx
│     │  │  │  ├─ (protected)
│     │  │  │  │  ├─ articles
│     │  │  │  │  │  └─ [id]
│     │  │  │  │  │     └─ edit
│     │  │  │  │  │        └─ page.tsx
│     │  │  │  │  ├─ books
│     │  │  │  │  │  ├─ [id]
│     │  │  │  │  │  │  └─ edit
│     │  │  │  │  │  │     └─ page.tsx
│     │  │  │  │  │  ├─ new
│     │  │  │  │  │  │  └─ page.tsx
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ drafts
│     │  │  │  │  │  ├─ [id]
│     │  │  │  │  │  │  └─ page.tsx
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ library
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ me
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ notifications
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ settings
│     │  │  │  │  │  ├─ plan
│     │  │  │  │  │  │  └─ page.tsx
│     │  │  │  │  │  ├─ profile
│     │  │  │  │  │  │  └─ page.tsx
│     │  │  │  │  │  └─ reading
│     │  │  │  │  │     └─ page.tsx
│     │  │  │  │  ├─ write
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  └─ layout.tsx
│     │  │  │  ├─ (public)
│     │  │  │  │  ├─ a
│     │  │  │  │  │  └─ [slug]
│     │  │  │  │  │     └─ page.tsx
│     │  │  │  │  ├─ b
│     │  │  │  │  │  └─ [id]
│     │  │  │  │  │     └─ page.tsx
│     │  │  │  │  ├─ music
│     │  │  │  │  │  ├─ suggest
│     │  │  │  │  │  │  └─ page.tsx
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ plus
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ privacy
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ support
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ terms
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ u
│     │  │  │  │  │  └─ [username]
│     │  │  │  │  │     ├─ opengraph-image.tsx
│     │  │  │  │  │     └─ page.tsx
│     │  │  │  │  └─ page.tsx
│     │  │  │  ├─ [...rest]
│     │  │  │  │  └─ page.tsx
│     │  │  │  ├─ admin
│     │  │  │  │  ├─ music
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ reports
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ support
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  └─ layout.tsx
│     │  │  │  ├─ loading
│     │  │  │  │  └─ page.tsx
│     │  │  │  ├─ layout.tsx
│     │  │  │  ├─ loading.tsx
│     │  │  │  └─ not-found.tsx
│     │  │  ├─ api
│     │  │  │  ├─ article-card
│     │  │  │  │  └─ [slug]
│     │  │  │  │     ├─ route.test.ts
│     │  │  │  │     └─ route.ts
│     │  │  │  ├─ article-view
│     │  │  │  │  ├─ route.test.ts
│     │  │  │  │  └─ route.ts
│     │  │  │  ├─ cron
│     │  │  │  │  ├─ dispatch-push
│     │  │  │  │  │  ├─ route.test.ts
│     │  │  │  │  │  └─ route.ts
│     │  │  │  │  └─ purge-articles
│     │  │  │  │     ├─ route.test.ts
│     │  │  │  │     └─ route.ts
│     │  │  │  ├─ profile-card
│     │  │  │  │  └─ [username]
│     │  │  │  │     ├─ route.test.ts
│     │  │  │  │     └─ route.ts
│     │  │  │  └─ stripe
│     │  │  │     └─ webhook
│     │  │  │        ├─ route.gaps.test.ts
│     │  │  │        ├─ route.test.ts
│     │  │  │        └─ route.ts
│     │  │  ├─ auth
│     │  │  │  └─ callback
│     │  │  │     ├─ route.test.ts
│     │  │  │     └─ route.ts
│     │  │  ├─ favicon.ico
│     │  │  │  ├─ route.test.ts
│     │  │  │  └─ route.ts
│     │  │  └─ globals.css
│     │  ├─ components
│     │  │  ├─ layout
│     │  │  │  ├─ BackToTop.tsx
│     │  │  │  ├─ Footer.tsx
│     │  │  │  ├─ FooterWave.tsx
│     │  │  │  ├─ GuestMenu.tsx
│     │  │  │  ├─ LangSegment.tsx
│     │  │  │  ├─ LangSwitch.tsx
│     │  │  │  ├─ LoadingOverlay.tsx
│     │  │  │  ├─ NavGroup.tsx
│     │  │  │  ├─ NavLinks.tsx
│     │  │  │  ├─ SmoothScroll.tsx
│     │  │  │  ├─ Spotlight.tsx
│     │  │  │  ├─ TopBar.tsx
│     │  │  │  └─ TopBarShell.tsx
│     │  │  ├─ preferences
│     │  │  │  ├─ AutoplayToggle.tsx
│     │  │  │  ├─ ThemeFavicon.test.tsx
│     │  │  │  ├─ ThemeFavicon.tsx
│     │  │  │  ├─ ThemeSegment.tsx
│     │  │  │  ├─ ThemeToggle.test.tsx
│     │  │  │  ├─ ThemeToggle.tsx
│     │  │  │  ├─ use-volume.test.tsx
│     │  │  │  ├─ use-volume.ts
│     │  │  │  └─ VolumeControl.tsx
│     │  │  └─ ui
│     │  │     ├─ search
│     │  │     │  ├─ SearchBox.tsx
│     │  │     │  ├─ SearchResults.tsx
│     │  │     │  ├─ use-url-query.test.tsx
│     │  │     │  └─ use-url-query.ts
│     │  │     ├─ Chip.tsx
│     │  │     ├─ Icon.tsx
│     │  │     ├─ Logo.tsx
│     │  │     ├─ Modal.tsx
│     │  │     ├─ PageScrollbar.tsx
│     │  │     ├─ SaveBar.tsx
│     │  │     ├─ Select.tsx
│     │  │     ├─ Spinner.tsx
│     │  │     ├─ SubmitProgress.tsx
│     │  │     ├─ Toast.tsx
│     │  │     ├─ Tooltip.tsx
│     │  │     └─ UnsavedChangesGuard.tsx
│     │  ├─ features
│     │  │  ├─ articles
│     │  │  │  ├─ components
│     │  │  │  │  ├─ AmbientFeed.tsx
│     │  │  │  │  ├─ article-card.tsx
│     │  │  │  │  ├─ ArticleActions.tsx
│     │  │  │  │  ├─ ArticleCard.tsx
│     │  │  │  │  ├─ ArticleCoverField.tsx
│     │  │  │  │  ├─ AtmosphereBar.tsx
│     │  │  │  │  ├─ ColorPicker.tsx
│     │  │  │  │  ├─ DraftActions.tsx
│     │  │  │  │  ├─ DraftParts.tsx
│     │  │  │  │  ├─ DraftsStats.tsx
│     │  │  │  │  ├─ Editor.tsx
│     │  │  │  │  ├─ FeedNav.tsx
│     │  │  │  │  ├─ Hero.tsx
│     │  │  │  │  ├─ LangField.tsx
│     │  │  │  │  ├─ LibraryItem.tsx
│     │  │  │  │  ├─ NameCard.tsx
│     │  │  │  │  ├─ NameCardArt.tsx
│     │  │  │  │  ├─ ReportButton.tsx
│     │  │  │  │  ├─ Reveal.tsx
│     │  │  │  │  ├─ ShareBgStudio.tsx
│     │  │  │  │  ├─ ShareCardLoader.tsx
│     │  │  │  │  ├─ SharePlusBadge.tsx
│     │  │  │  │  ├─ SharePresets.tsx
│     │  │  │  │  ├─ ShareSheet.tsx
│     │  │  │  │  ├─ ShareStats.tsx
│     │  │  │  │  ├─ SongSearch.tsx
│     │  │  │  │  ├─ StoryGrid.tsx
│     │  │  │  │  ├─ StoryRenderer.tsx
│     │  │  │  │  ├─ TiltArticle.tsx
│     │  │  │  │  ├─ ViewTracker.tsx
│     │  │  │  │  ├─ WriteForm.tsx
│     │  │  │  │  └─ WritingGoal.tsx
│     │  │  │  ├─ lib
│     │  │  │  │  ├─ share
│     │  │  │  │  │  ├─ share-actions.test.ts
│     │  │  │  │  │  ├─ share-actions.ts
│     │  │  │  │  │  ├─ share-actor.test.ts
│     │  │  │  │  │  ├─ share-actor.ts
│     │  │  │  │  │  ├─ share-bg.test.ts
│     │  │  │  │  │  ├─ share-bg.ts
│     │  │  │  │  │  ├─ share-entitlement.test.ts
│     │  │  │  │  │  ├─ share-entitlement.ts
│     │  │  │  │  │  ├─ share-fit.test.ts
│     │  │  │  │  │  ├─ share-fit.ts
│     │  │  │  │  │  ├─ share-links.test.ts
│     │  │  │  │  │  ├─ share-links.ts
│     │  │  │  │  │  ├─ share-options.test.ts
│     │  │  │  │  │  ├─ share-options.ts
│     │  │  │  │  │  ├─ share-sign.test.ts
│     │  │  │  │  │  ├─ share-sign.ts
│     │  │  │  │  │  ├─ share-units.test.ts
│     │  │  │  │  │  └─ share-units.ts
│     │  │  │  │  ├─ actions.test.ts
│     │  │  │  │  ├─ actions.ts
│     │  │  │  │  ├─ cover.test.ts
│     │  │  │  │  ├─ cover.ts
│     │  │  │  │  ├─ detect-lang.test.ts
│     │  │  │  │  ├─ detect-lang.ts
│     │  │  │  │  ├─ mood-palette.test.ts
│     │  │  │  │  ├─ mood-palette.ts
│     │  │  │  │  ├─ queries.test.ts
│     │  │  │  │  ├─ queries.ts
│     │  │  │  │  ├─ search.test.ts
│     │  │  │  │  ├─ search.ts
│     │  │  │  │  ├─ trend.test.ts
│     │  │  │  │  ├─ trend.ts
│     │  │  │  │  ├─ view-stats.test.ts
│     │  │  │  │  └─ view-stats.ts
│     │  │  │  └─ types.ts
│     │  │  ├─ auth
│     │  │  │  ├─ components
│     │  │  │  │  ├─ AuthHeading.tsx
│     │  │  │  │  ├─ AuthShell.tsx
│     │  │  │  │  ├─ Captcha.tsx
│     │  │  │  │  ├─ CheckEmailPanel.tsx
│     │  │  │  │  ├─ Field.tsx
│     │  │  │  │  ├─ ForgotPasswordForm.tsx
│     │  │  │  │  ├─ LoginForm.tsx
│     │  │  │  │  ├─ PasswordField.tsx
│     │  │  │  │  ├─ ResetPasswordForm.tsx
│     │  │  │  │  ├─ SamplePanel.tsx
│     │  │  │  │  ├─ SignupForm.tsx
│     │  │  │  │  └─ UserMenu.tsx
│     │  │  │  └─ lib
│     │  │  │     ├─ auth-href.test.ts
│     │  │  │     ├─ auth-href.ts
│     │  │  │     ├─ auth.test.ts
│     │  │  │     ├─ auth.ts
│     │  │  │     ├─ focus-invalid.test.ts
│     │  │  │     ├─ focus-invalid.ts
│     │  │  │     ├─ password-policy.test.ts
│     │  │  │     ├─ password-policy.ts
│     │  │  │     ├─ queries.test.ts
│     │  │  │     ├─ queries.ts
│     │  │  │     ├─ reset.test.ts
│     │  │  │     └─ reset.ts
│     │  │  ├─ books
│     │  │  │  ├─ components
│     │  │  │  │  ├─ ArticleBooks.tsx
│     │  │  │  │  ├─ BookCard.tsx
│     │  │  │  │  ├─ BookCover.tsx
│     │  │  │  │  ├─ BookForm.tsx
│     │  │  │  │  ├─ BookMood.tsx
│     │  │  │  │  ├─ BookPicker.tsx
│     │  │  │  │  ├─ BookShelf.tsx
│     │  │  │  │  ├─ BookStage.tsx
│     │  │  │  │  ├─ BookTilt.tsx
│     │  │  │  │  ├─ BuyLinks.tsx
│     │  │  │  │  ├─ SelectedShelf.tsx
│     │  │  │  │  └─ StickyBuy.tsx
│     │  │  │  ├─ lib
│     │  │  │  │  ├─ actions.test.ts
│     │  │  │  │  ├─ actions.ts
│     │  │  │  │  ├─ coverPalette.test.tsx
│     │  │  │  │  ├─ coverPalette.ts
│     │  │  │  │  ├─ queries.test.ts
│     │  │  │  │  ├─ queries.ts
│     │  │  │  │  ├─ shops.test.ts
│     │  │  │  │  └─ shops.ts
│     │  │  │  └─ types.ts
│     │  │  ├─ engagement
│     │  │  │  └─ lib
│     │  │  │     ├─ actions.test.ts
│     │  │  │     ├─ actions.ts
│     │  │  │     ├─ queries.test.ts
│     │  │  │     └─ queries.ts
│     │  │  ├─ legal
│     │  │  │  ├─ components
│     │  │  │  │  ├─ LegalBody.tsx
│     │  │  │  │  ├─ LegalDialog.tsx
│     │  │  │  │  ├─ LegalGate.tsx
│     │  │  │  │  ├─ LegalLinks.tsx
│     │  │  │  │  └─ LegalPage.tsx
│     │  │  │  ├─ content.test.ts
│     │  │  │  └─ content.ts
│     │  │  ├─ music
│     │  │  │  ├─ components
│     │  │  │  │  ├─ DefaultMark.tsx
│     │  │  │  │  ├─ HookEditor.tsx
│     │  │  │  │  ├─ MusicAdmin.tsx
│     │  │  │  │  ├─ MusicHome.tsx
│     │  │  │  │  ├─ MusicPlayer.tsx
│     │  │  │  │  ├─ PlayerCard.tsx
│     │  │  │  │  ├─ RangeBar.tsx
│     │  │  │  │  ├─ ScratchVinyl.tsx
│     │  │  │  │  ├─ Segmented.tsx
│     │  │  │  │  ├─ SoundtrackPicker.tsx
│     │  │  │  │  ├─ SuggestForm.tsx
│     │  │  │  │  ├─ ThemeVinyl.tsx
│     │  │  │  │  ├─ TrackNameFields.tsx
│     │  │  │  │  └─ Vinyl.tsx
│     │  │  │  ├─ lib
│     │  │  │  │  ├─ admin.test.ts
│     │  │  │  │  ├─ admin.ts
│     │  │  │  │  ├─ daily-vinyl.test.ts
│     │  │  │  │  ├─ daily-vinyl.ts
│     │  │  │  │  ├─ hook-limits.test.ts
│     │  │  │  │  ├─ hook-limits.ts
│     │  │  │  │  ├─ parse-title.test.ts
│     │  │  │  │  ├─ parse-title.ts
│     │  │  │  │  ├─ queries.test.ts
│     │  │  │  │  ├─ queries.ts
│     │  │  │  │  ├─ search.test.ts
│     │  │  │  │  ├─ search.ts
│     │  │  │  │  ├─ suggest.test.ts
│     │  │  │  │  ├─ suggest.ts
│     │  │  │  │  ├─ use-ambient-follow.test.tsx
│     │  │  │  │  ├─ use-ambient-follow.ts
│     │  │  │  │  ├─ use-vinyl-player.test.tsx
│     │  │  │  │  ├─ use-vinyl-player.ts
│     │  │  │  │  ├─ use-youtube-clip.test.tsx
│     │  │  │  │  ├─ use-youtube-clip.ts
│     │  │  │  │  ├─ wave-mask.test.ts
│     │  │  │  │  ├─ wave-mask.ts
│     │  │  │  │  ├─ youtube-meta.test.ts
│     │  │  │  │  ├─ youtube-meta.ts
│     │  │  │  │  ├─ youtube.test.ts
│     │  │  │  │  ├─ youtube.ts
│     │  │  │  │  ├─ yt-api.test.tsx
│     │  │  │  │  └─ yt-api.ts
│     │  │  │  └─ types.ts
│     │  │  ├─ notifications
│     │  │  │  ├─ components
│     │  │  │  │  ├─ NotificationBell.tsx
│     │  │  │  │  ├─ NotificationItem.tsx
│     │  │  │  │  ├─ NotificationList.tsx
│     │  │  │  │  ├─ NotificationsPage.tsx
│     │  │  │  │  ├─ NotifIcon.tsx
│     │  │  │  │  ├─ PushToggle.tsx
│     │  │  │  │  ├─ RefreshButton.tsx
│     │  │  │  │  ├─ StaffQueueBar.tsx
│     │  │  │  │  └─ Tip.tsx
│     │  │  │  ├─ hooks
│     │  │  │  │  ├─ useNotifications.test.tsx
│     │  │  │  │  └─ useNotifications.ts
│     │  │  │  └─ lib
│     │  │  │     ├─ actions.test.ts
│     │  │  │     ├─ actions.ts
│     │  │  │     ├─ notify.test.ts
│     │  │  │     ├─ notify.ts
│     │  │  │     ├─ push-endpoint.test.ts
│     │  │  │     ├─ push-endpoint.ts
│     │  │  │     ├─ push.test.ts
│     │  │  │     ├─ push.ts
│     │  │  │     ├─ queries.test.ts
│     │  │  │     ├─ queries.ts
│     │  │  │     ├─ registry.test.ts
│     │  │  │     └─ registry.ts
│     │  │  ├─ profile
│     │  │  │  ├─ components
│     │  │  │  │  ├─ ActivityGrid.tsx
│     │  │  │  │  ├─ Avatar.tsx
│     │  │  │  │  ├─ CountUp.tsx
│     │  │  │  │  ├─ FollowButton.tsx
│     │  │  │  │  ├─ ImageCropModal.tsx
│     │  │  │  │  ├─ MoodPrint.tsx
│     │  │  │  │  ├─ OwnerViews.tsx
│     │  │  │  │  ├─ ProfileAmbient.tsx
│     │  │  │  │  ├─ ProfileImageEditor.tsx
│     │  │  │  │  ├─ ProfileStats.tsx
│     │  │  │  │  ├─ ShareButton.tsx
│     │  │  │  │  ├─ ThemeSongCard.tsx
│     │  │  │  │  └─ ThemeSongField.tsx
│     │  │  │  ├─ hooks
│     │  │  │  │  ├─ useProfileForm.test.tsx
│     │  │  │  │  └─ useProfileForm.ts
│     │  │  │  ├─ lib
│     │  │  │  │  ├─ actions.test.ts
│     │  │  │  │  ├─ actions.ts
│     │  │  │  │  ├─ profile-form.test.ts
│     │  │  │  │  ├─ profile-form.ts
│     │  │  │  │  ├─ profile-image.test.ts
│     │  │  │  │  ├─ profile-image.ts
│     │  │  │  │  ├─ profile-mapper.test.ts
│     │  │  │  │  ├─ profile-mapper.ts
│     │  │  │  │  ├─ queries.test.ts
│     │  │  │  │  ├─ queries.ts
│     │  │  │  │  ├─ share-card.test.ts
│     │  │  │  │  ├─ share-card.tsx
│     │  │  │  │  ├─ social.test.ts
│     │  │  │  │  ├─ social.ts
│     │  │  │  │  ├─ stats.test.ts
│     │  │  │  │  ├─ stats.ts
│     │  │  │  │  ├─ theme-clip.test.ts
│     │  │  │  │  └─ theme-clip.ts
│     │  │  │  └─ types.ts
│     │  │  ├─ reading
│     │  │  │  ├─ components
│     │  │  │  │  ├─ ForYouNotice.tsx
│     │  │  │  │  ├─ ForYouReset.tsx
│     │  │  │  │  ├─ ReadingControls.tsx
│     │  │  │  │  └─ ReadingInsights.tsx
│     │  │  │  ├─ lib
│     │  │  │  │  ├─ actions.test.ts
│     │  │  │  │  ├─ actions.ts
│     │  │  │  │  ├─ insights.test.ts
│     │  │  │  │  ├─ insights.ts
│     │  │  │  │  ├─ queries.test.ts
│     │  │  │  │  └─ queries.ts
│     │  │  │  └─ types.ts
│     │  │  ├─ reports
│     │  │  │  ├─ components
│     │  │  │  │  ├─ parts.tsx
│     │  │  │  │  ├─ ReportDetail.tsx
│     │  │  │  │  └─ ReportsAdmin.tsx
│     │  │  │  ├─ lib
│     │  │  │  │  ├─ admin.test.ts
│     │  │  │  │  ├─ admin.ts
│     │  │  │  │  ├─ queries.test.ts
│     │  │  │  │  └─ queries.ts
│     │  │  │  └─ types.ts
│     │  │  ├─ subscription
│     │  │  │  ├─ components
│     │  │  │  │  ├─ AutoRefresh.tsx
│     │  │  │  │  ├─ CancelPlanButton.tsx
│     │  │  │  │  ├─ FeatureGate.tsx
│     │  │  │  │  ├─ LockedFeature.tsx
│     │  │  │  │  ├─ ManageBillingButton.tsx
│     │  │  │  │  ├─ PlusBadge.tsx
│     │  │  │  │  ├─ PlusCheckout.tsx
│     │  │  │  │  ├─ PlusCta.tsx
│     │  │  │  │  ├─ PlusFeatureList.tsx
│     │  │  │  │  ├─ PlusIcons.tsx
│     │  │  │  │  ├─ ResumePlanButton.tsx
│     │  │  │  │  └─ SubscriptionPanel.tsx
│     │  │  │  └─ lib
│     │  │  │     ├─ actions.test.ts
│     │  │  │     ├─ actions.ts
│     │  │  │     ├─ customer.test.ts
│     │  │  │     ├─ customer.ts
│     │  │  │     ├─ format.test.ts
│     │  │  │     ├─ format.ts
│     │  │  │     ├─ limits.test.ts
│     │  │  │     ├─ limits.ts
│     │  │  │     ├─ offer.test.ts
│     │  │  │     ├─ offer.ts
│     │  │  │     ├─ options.test.ts
│     │  │  │     ├─ options.ts
│     │  │  │     ├─ page-gate.test.ts
│     │  │  │     ├─ page-gate.tsx
│     │  │  │     ├─ plans.test.ts
│     │  │  │     ├─ plans.ts
│     │  │  │     ├─ plus-features.test.ts
│     │  │  │     ├─ plus-features.ts
│     │  │  │     ├─ service-client.test.ts
│     │  │  │     ├─ service-client.ts
│     │  │  │     ├─ stripe.test.ts
│     │  │  │     ├─ stripe.ts
│     │  │  │     ├─ upgrade.test.ts
│     │  │  │     ├─ upgrade.ts
│     │  │  │     ├─ webhook.gaps.test.ts
│     │  │  │     ├─ webhook.test.ts
│     │  │  │     └─ webhook.ts
│     │  │  └─ support
│     │  │     ├─ components
│     │  │     │  ├─ SupportAdmin.tsx
│     │  │     │  ├─ SupportDetail.tsx
│     │  │     │  └─ SupportForm.tsx
│     │  │     ├─ lib
│     │  │     │  ├─ actions.test.ts
│     │  │     │  ├─ actions.ts
│     │  │     │  ├─ admin-actions.test.ts
│     │  │     │  ├─ admin-actions.ts
│     │  │     │  ├─ queries.test.ts
│     │  │     │  └─ queries.ts
│     │  │     └─ types.ts
│     │  ├─ lib
│     │  │  ├─ auth
│     │  │  │  ├─ access.test.ts
│     │  │  │  ├─ access.ts
│     │  │  │  ├─ guards.test.ts
│     │  │  │  ├─ guards.ts
│     │  │  │  ├─ safe-next.test.ts
│     │  │  │  ├─ safe-next.ts
│     │  │  │  ├─ session.test.ts
│     │  │  │  ├─ session.ts
│     │  │  │  ├─ staff-badges.test.ts
│     │  │  │  └─ staff-badges.ts
│     │  │  ├─ entitlements
│     │  │  │  ├─ catalog.test.ts
│     │  │  │  ├─ catalog.ts
│     │  │  │  ├─ index.test.ts
│     │  │  │  └─ index.ts
│     │  │  ├─ i18n
│     │  │  │  ├─ articles
│     │  │  │  │  ├─ articles.ts
│     │  │  │  │  ├─ editor-dict.ts
│     │  │  │  │  ├─ share-plus.ts
│     │  │  │  │  ├─ share-stats.ts
│     │  │  │  │  ├─ share.snippet.ts
│     │  │  │  │  └─ share.ts
│     │  │  │  ├─ auth
│     │  │  │  │  └─ auth.ts
│     │  │  │  ├─ billing
│     │  │  │  │  ├─ billing.ts
│     │  │  │  │  └─ entitlements.ts
│     │  │  │  ├─ books
│     │  │  │  │  └─ books.ts
│     │  │  │  ├─ engagement
│     │  │  │  │  └─ engagement.ts
│     │  │  │  ├─ legal
│     │  │  │  │  └─ legal.ts
│     │  │  │  ├─ library
│     │  │  │  │  └─ library.ts
│     │  │  │  ├─ music
│     │  │  │  │  ├─ admin.ts
│     │  │  │  │  ├─ hook.ts
│     │  │  │  │  ├─ music.ts
│     │  │  │  │  └─ suggest.ts
│     │  │  │  ├─ notifications
│     │  │  │  │  └─ notifications.ts
│     │  │  │  ├─ profile
│     │  │  │  │  └─ profile.ts
│     │  │  │  ├─ reading
│     │  │  │  │  └─ reading.ts
│     │  │  │  ├─ reports
│     │  │  │  │  └─ admin.ts
│     │  │  │  ├─ support
│     │  │  │  │  ├─ admin.ts
│     │  │  │  │  └─ support.ts
│     │  │  │  ├─ common.ts
│     │  │  │  ├─ index.ts
│     │  │  │  ├─ parity.test.ts
│     │  │  │  └─ t.ts
│     │  │  ├─ images
│     │  │  │  ├─ upload.test.ts
│     │  │  │  └─ upload.ts
│     │  │  ├─ og
│     │  │  │  ├─ fonts.test.ts
│     │  │  │  ├─ fonts.ts
│     │  │  │  ├─ logo-full.test.ts
│     │  │  │  └─ logo-full.ts
│     │  │  ├─ supabase
│     │  │  │  ├─ admin.test.ts
│     │  │  │  ├─ admin.ts
│     │  │  │  ├─ client.test.ts
│     │  │  │  ├─ client.ts
│     │  │  │  ├─ helpers.test.ts
│     │  │  │  ├─ helpers.ts
│     │  │  │  ├─ server.test.ts
│     │  │  │  └─ server.ts
│     │  │  ├─ daily.test.ts
│     │  │  ├─ daily.ts
│     │  │  ├─ data.test.ts
│     │  │  ├─ data.ts
│     │  │  ├─ drop-cap.test.ts
│     │  │  ├─ drop-cap.ts
│     │  │  ├─ fuzzy.test.ts
│     │  │  ├─ fuzzy.ts
│     │  │  ├─ nav.test.ts
│     │  │  ├─ nav.ts
│     │  │  ├─ palette.test.ts
│     │  │  ├─ palette.ts
│     │  │  ├─ plain-text.test.ts
│     │  │  ├─ plain-text.ts
│     │  │  ├─ search.test.ts
│     │  │  ├─ search.ts
│     │  │  ├─ slug.test.ts
│     │  │  ├─ slug.ts
│     │  │  ├─ taxonomy.test.ts
│     │  │  ├─ taxonomy.ts
│     │  │  ├─ types.ts
│     │  │  ├─ use-dropdown-presence.test.tsx
│     │  │  ├─ use-dropdown-presence.ts
│     │  │  ├─ use-fuzzy.test.tsx
│     │  │  └─ use-fuzzy.ts
│     │  ├─ types
│     │  │  └─ css.d.ts
│     │  ├─ middleware.test.ts
│     │  └─ middleware.ts
│     ├─ tests
│     │  ├─ db
│     │  │  ├─ __snapshots__
│     │  │  │  ├─ anon-executable.txt
│     │  │  │  ├─ authenticated-executable.txt
│     │  │  │  └─ client-writable-tables.txt
│     │  │  ├─ _act.ts
│     │  │  ├─ _global-setup.ts
│     │  │  ├─ _helpers.ts
│     │  │  ├─ articles.db.test.ts
│     │  │  ├─ billing-gaps.db.test.ts
│     │  │  ├─ billing.db.test.ts
│     │  │  ├─ books.db.test.ts
│     │  │  ├─ engagement-limits.db.test.ts
│     │  │  ├─ engagement.db.test.ts
│     │  │  ├─ integrity.db.test.ts
│     │  │  ├─ music-suggestion.db.test.ts
│     │  │  ├─ music.db.test.ts
│     │  │  ├─ notifications.db.test.ts
│     │  │  ├─ privileges-extra.db.test.ts
│     │  │  ├─ privileges.db.test.ts
│     │  │  ├─ profile.db.test.ts
│     │  │  ├─ rate-limit-triggers.db.test.ts
│     │  │  ├─ reading-profile.db.test.ts
│     │  │  ├─ reports.db.test.ts
│     │  │  ├─ rls.db.test.ts
│     │  │  ├─ sec-extra.db.test.ts
│     │  │  ├─ share.db.test.ts
│     │  │  ├─ support.db.test.ts
│     │  │  └─ terms.db.test.ts
│     │  └─ mocks
│     │     ├─ supabase.test.ts
│     │     └─ supabase.ts
│     ├─ .gitignore
│     ├─ cov.txt
│     ├─ eslint.config.mjs
│     ├─ next.config.mjs
│     ├─ package.json
│     ├─ patch-security-audit-2.mjs
│     ├─ patch-security-audit.mjs
│     ├─ postcss.config.mjs
│     ├─ README.md
│     ├─ README.txt
│     ├─ tailwind.config.ts
│     ├─ tsconfig.json
│     ├─ vercel.json
│     ├─ vitest.config.mts
│     └─ vitest.setup.ts
├─ docs
│  ├─ Logify — Test Plan (Vitest + Playwright).md
│  ├─ Logify___Test_Plan__Vitest___Playwright__v1_3.md
│  ├─ Logify___Test_Plan__Vitest___Playwright__v1_4.md
│  ├─ Logify___Test_Plan__Vitest___Playwright__v1_5.md
│  ├─ Logify___Test_Plan__Vitest___Playwright__v1_7.md
│  ├─ Logify___Test_Plan__Vitest___Playwright__v1_8.md
│  ├─ Logify___Test_Plan__Vitest___Playwright__v1.1.md
│  ├─ Logify___Test_Plan__Vitest___Playwright__v1.2.md
│  ├─ security-report.json
│  ├─ security-report.md
│  ├─ stripe-test-guide.md
│  ├─ test-findings-batch8.md
│  └─ test-findings.md
├─ supabase
│  ├─ migrations
│  │  ├─ 20261021000000_init_schema.sql
│  │  ├─ 20261021000001_article_lang_detect.sql
│  │  ├─ 20261021000004_lang_mix.sql
│  │  ├─ 20261021000005_grant_login.sql
│  │  ├─ 20261021000006_grant_user.sql
│  │  ├─ 20261021000007_user_tagline_length.sql
│  │  ├─ 20261021000008_profile_image.sql
│  │  ├─ 20261021000009_grant_article.sql
│  │  ├─ 20261021000010_admin_music.sql
│  │  ├─ 20261024000000_purge_music_suggestions.sql
│  │  ├─ 20261024000001_admin_delete_tracks.sql
│  │  ├─ 20261024000002_admin_approve_hooks.sql
│  │  ├─ 20261024000003_create_article.sql
│  │  ├─ 20261024000004_storage_image_bucket.sql
│  │  ├─ 20261024000005_article_custom_hook.sql
│  │  ├─ 20261024000006_update_article.sql
│  │  ├─ 20261025000000_article_write_fixes.sql
│  │  ├─ 20261025000001_revoke_table_wide_article_grants.sql
│  │  ├─ 20261025000003_article_moods_books_policies.sql
│  │  ├─ 20261025000004_fix_article_mood_triggers.sql
│  │  ├─ 20261025000005_purge_preview_and_cleanup.sql
│  │  ├─ 20261105000001_music_admin_rate_limit.sql
│  │  ├─ 20261106000000_entitlements_core.sql
│  │  ├─ 20261106000001_entitlements_enforcement.sql
│  │  ├─ 20261106000002_staff_plan.sql
│  │  ├─ 20261106000003_revoke_login_resolver.sql
│  │  ├─ 20261106000004_perf_indexes.sql
│  │  ├─ 20261110000000_user_theme_clip.sql
│  │  ├─ 20261111000000_articles_guard_publish_checks.sql
│  │  ├─ 20261112000000_daily_vinyl.sql
│  │  ├─ 20261112000001_default_hook_rules.sql
│  │  ├─ 20261113000000_delete_article.sql
│  │  ├─ 20261113000001_purge_deleted_articles.sql
│  │  ├─ 20261113000002_admin_update_track_meta.sql
│  │  ├─ 20261113000003_report_article.sql
│  │  ├─ 20261113000004_engagement.sql
│  │  ├─ 20261113000005_engagement_rate_limit.sql
│  │  ├─ 20261114000001_share_events.sql
│  │  ├─ 20261115000001_share_links_stats.sql
│  │  ├─ 20261116000001_share_presets_plus.sql
│  │  ├─ 20261116000002_share_rate_limit.sql
│  │  ├─ 20261116000003_share_plus_features.sql
│  │  ├─ 20261116000004_share_presets_gate.sql
│  │  ├─ 20261116000005_article_views.sql
│  │  ├─ 20261116000006_view_counts.sql
│  │  ├─ 20261116000007_record_view_noop.sql
│  │  ├─ 20261116000008_trend_v2.sql
│  │  ├─ 20261116000009_trend_deadband.sql
│  │  ├─ 20261117000000_admin_reports.sql
│  │  ├─ 20261118000000_books.sql
│  │  ├─ 20261119000000_reading_profile.sql
│  │  ├─ 20261120000000_billing_stripe.sql
│  │  ├─ 20261121000000_sec_p1_privileges.sql
│  │  ├─ 20261121000001_sec_p1_integrity.sql
│  │  ├─ 20261121000002_sec_p2_service_wrappers.sql
│  │  ├─ 20261121000003_sec_p2_revoke_client_rpc.sql
│  │  ├─ 20261121000004_sec_p3_hygiene.sql
│  │  ├─ 20261121000005_sec_p3_hide_review_flags.sql
│  │  ├─ 20261123000000_report_hardening.sql
│  │  ├─ 20261123000001_support.sql
│  │  ├─ 20261123000002_terms_version.sql
│  │  ├─ 20261123000003_admin_reports_new_reporters.sql
│  │  ├─ 20261123000004_support_read_split.sql
│  │  ├─ 20261124000000_notifications.sql
│  │  ├─ 20261124000001_report_abuse_guards.sql
│  │  ├─ 20261125000000_media_base_url.sql
│  │  ├─ 20261126000000_fix_review_reasons.sql
│  │  ├─ 20261129000000_test_findings_fixes.sql
│  │  ├─ 20261130000000_rate_limit_staff_exempt.sql
│  │  ├─ 20261130000001_engagement_rate_limit_keys.sql
│  │  ├─ 20261130000002_revoke_truncate_trigger.sql
│  │  ├─ 20261130000003_push_endpoint_allowlist.sql
│  │  ├─ 20261130000004_hide_deleted_author_articles.sql
│  │  └─ 20261201000000_block_proto_keys_in_content.sql
│  ├─ snippets
│  │  ├─ 00_phase0_checks.sql
│  │  ├─ 01_seed_cleanup_and_followup.sql
│  │  ├─ 02_review_allowlisted_functions.sql
│  │  ├─ 99_verify_rls.sql
│  │  ├─ 99_verify_support.sql
│  │  ├─ activate_plus.sql
│  │  ├─ notifications_cron.sql
│  │  ├─ plus_toggle.sql
│  │  ├─ rollback_reading_profile.sql
│  │  ├─ test_cancel_flow.sql
│  │  └─ verify_reading_profile.sql
│  ├─ config.toml
│  └─ seed.sql
├─ .gitignore
├─ package.json
├─ pnpm-workspace.yaml
└─ README.md
```
