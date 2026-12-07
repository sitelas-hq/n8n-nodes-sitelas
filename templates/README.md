# Workflow templates

Import a file in n8n (Workflows → Import from File), then pick your accounts,
your site, and (for Google) the business location or the sheet.

| File | What it does | Publishes |
|---|---|---|
| `google-reviews-to-testimonials.json` | A new Google Business Profile review with 4 or 5 stars and a comment goes into the site's testimonials, in the reviewer's own words. | Automatically (risky changes still wait for the owner) |
| `google-sheets-rows-to-site-items.json` | A new or changed Google Sheets row becomes an item on the site (listing, product, menu item, team member), or updates the one with the same name. An `Image URL`, `Image` or `Photo` column is used for the picture. | No: the owner approves on sitelas.com |
