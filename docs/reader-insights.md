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
