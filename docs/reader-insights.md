# Studio analytics

Open Studio with an owner account. The Overview and Daily tabs work with the existing Studio analytics schema. Daily totals use UTC. The hourly switch changes the hour labels and groups the same visits in UTC or India time.

## Database update

Before releasing the Bookshelf and Notebook tracking changes, apply these migrations in order to production Supabase, skipping any already recorded as applied.

1. `202612180001_reader_insights.sql` accepts the new page types.
2. `202612180002_analytics_page_labels.sql` labels them in the owner report.
3. `202612180003_welcome_claim.sql` reserves a pending welcome email for 15 minutes. A later signup can retry an unsuccessful send during the original 23-hour window.

The migrations preserve earlier visits. Deploy the updated site after the database change to start collecting the new landing page counts. Local previews use the configured project unless the sample fixture is selected.

An owner can refresh Studio to check the hourly distribution, retention, quick visits, device and source comparisons, paths and launch windows. No browser IDs leave the aggregate query. Without this update, launch reports use UTC calendar dates, and unavailable reports are omitted or marked. Existing opt-outs apply.

## Interpreting reports

- Weekly reports cover the last complete Monday through Sunday. They refresh when Analytics opens or refreshes. Alerts appear in Studio for a completed day at least 10 views, 50% and two standard deviations away from the previous seven-day mean. No emails are sent.
- Active time measures focused time. Completion measures scrolling to the end. Neither proves that someone read every word.
- Reader counts identify browsers. Retention counts a later-day visit within 7, 30 or 90 days of the first recorded visit. Only first visits with the entire observation window available count.
- Source follow rates use measured article visits. Follows on article reports count confirmations in the selected dates. A follow may be confirmed later than its original visit.
- Publication windows use the current published timestamp. Calendar comparisons count all site views, including unrelated visits. Topic totals overlap. Publishing-time rankings require three complete first-day windows per group.
- Page types include tracked landing pages. Section comparisons classify published posts using their current tags and collection. New landing page counts have no historical backfill.

Run `npm.cmd test` to verify the migration on the in-memory database, and `npm.cmd run check` for the Astro client.

## Page activity

Apply `supabase/migrations/202612190001_page_activity.sql` after the welcome claim migration, then deploy the site. The migration replaces functions in place and preserves existing grants and visits. No backfill is required.

Open Studio → Analytics → Content → Page activity. The date filter uses the UTC start of each visit. Views count visits once even if a reader clicks several links. Signups count visits with a new, activated subscription. Repeat submissions by an existing subscriber do not count. Attribution requires a matching visit and browser from the past day on Writing, Subscribe or an article. The existing Growth funnel remains article-only.

The report combines the six named contact and social destinations with outbound essay links. Other external essay hosts are grouped under Other. Sharing controls count as clicks, not proof that a message was sent. Site controls are stored separately from numbered essay links so article rankings keep their original meaning. No historical site-control activity is inferred.

Study tools and worksheets, resource templates and individual Notebook notes have separate page keys. Only static template identifiers, coarse destination labels and essay hostnames are used, without link paths, query strings or email addresses. DNT and GPC suppress collection and signup attribution. The readership request uses an origin-only referrer.

## Journeys, loyalty and reading depth

Apply `202612230001_behavior_report.sql` after page activity and before deploying Studio. The owner-only report returns aggregates for the selected UTC dates. Existing visits supply historical depth and inferred transitions. Tracking coverage varies by page and opt-out settings.

- Overview and Daily compare complete days. Sources flags increases of at least ten views, half the prior seven-day mean and two population standard deviations. Source changes explain counts, not causality.
- Readers groups consecutive page opens in the same browser within 30 minutes. A page can be an entry and an exit. Exits are provisional until 30 minutes have elapsed. Loyalty counts browsers seen on an earlier UTC date.
- Engagement uses maximum scroll depth per view, in ten steps. Growth counts distinct browsers opening an article and then subscribing on that or a later visit in range. It excludes subscriptions without an attributed visit.
