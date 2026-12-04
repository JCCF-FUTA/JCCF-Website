# Fellowship sheet

**Edit fellowships in `Fellowship data.md`** (in the project folder), not here. `npm run fellowships` turns it
into `fellowships.csv`, the file the site reads; it also runs by itself before `npm run dev` and `npm run build`.
The top of `Fellowship data.md` explains the format. Commit both files.

`fellowships.csv` is the site's fellowship list until Sanity has fellowships in it (then Sanity wins). It's
rewritten from the .md every time, so changes made to it directly are lost. Its columns, for reference:

| Column | What it holds | Example |
|---|---|---|
| `name` | Full name. Don't change it: it's how rows match the registered list. | Mountain of Fire and Miracles Campus Fellowship |
| `short_name` | Short name. Also gives the page address (`/fellowships/mfmcf`). | MFMCF |
| `description`, `history` | The "About" and "History" text. | |
| `meetings` | Every regular meeting, separated by `;`. Each is: day, time, what it is. | Sunday 8:00 AM Service; Tuesday 6:00 PM Bible Study |
| `venue` | Where they meet. | Behind Redemption Lodge, Apatapiti, FUTA Southgate |
| `president_name`, `contact_phone`, `email` | | +234 801 234 5678 |
| `whatsapp_link`, `instagram`, `facebook`, `youtube`, `tiktok`, `x`, `telegram`, `website` | Full links. | https://www.instagram.com/rcffuta/ |
| `logo_url` | A file in `public/fellowships/`. | /fellowships/mfmcf.webp |
| `status` | `active`, or `inactive` to hide it from the site. | active |
| `notes` | Never shown on the site (but the repository is public). | |

- Once a row has **meetings or a venue** filled in, its schedule is shown as confirmed. Rows
  left blank keep the sample schedule, which only shows in development and never in production.
- Empty cells never erase anything. A cell that's wrong (an unknown day, a link without https://) is
  skipped, and the terminal running `npm run dev` or `npm run build` says which fellowship to fix.
- **Moving to Sanity later:** open `/studio/import` and upload this file. Logos in
  `public/fellowships/` upload too, as long as the Studio is on the same site.

## Photos

Put the original photos in `Fellowship info/`, then run **`npm run photos`**. It makes web-sized copies
in `public/` and writes `content/photos.json` (both get committed; the originals don't need to be).

- **Fellowship photos:** one folder per fellowship in `Fellowship info/Fellowship images/`, named by
  short name (`LCF`), full name, or the first word of the name (`ECWA` for ECWA Student Ministry). File
  names inside don't matter. The main photo (cards and page header) is the first landscape photo; to
  choose it yourself, rename that file so it starts with `cover`. All of them show under **Photos** on the
  fellowship's page. Single files named after a fellowship (`CYF.jpg`, `CYF 2.jpg`) still work. A folder
  or file that matches no fellowship is listed in the terminal.
- **Site photos:** `Fellowship info/pictures/`. The home page uses `Hero image`, `find a fellowship`,
  `watch sermons`, `history` and `give`. To change one, replace the file with the same name and run
  the command again.
