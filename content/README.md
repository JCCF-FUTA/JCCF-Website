# Fellowship sheet

`fellowships.csv` is the site's fellowship list until Sanity is connected. One row per fellowship.
Open it in Google Sheets, LibreOffice Calc or Excel, fill in a row, save it **as CSV (UTF-8)**, and the
site picks it up. `npm run dev` reloads it on save; production picks it up on the next deploy.

| Column | What to write | Example |
|---|---|---|
| `name` | Full name. Don't change it: it's how rows match the registered list. | Mountain of Fire and Miracles Campus Fellowship |
| `short_name` | Short name. Also gives the page address (`/fellowships/mfmcf`). | MFMCF |
| `description` | The "About" paragraph. | |
| `meetings` | Every regular meeting, separated by `;`. Each is: day, time, what it is. | Sunday 8:00 AM Service; Tuesday 6:00 PM Bible Study |
| `venue` | Where they meet. | Behind Redemption Lodge, Apatapiti, FUTA Southgate |
| `president_name` | Current president. | |
| `contact_phone` | Phone number. Write it as +234…: Excel drops the leading 0 from 080…. | +234 801 234 5678 |
| `whatsapp_link` | Full link, starting with https:// | https://chat.whatsapp.com/… or https://wa.me/234801… |
| `email` | Fellowship email. | rcffuta@gmail.com |
| `instagram`, `facebook`, `youtube`, `tiktok`, `x`, `telegram`, `website` | Full links, starting with https:// | https://www.instagram.com/rcffuta/ |
| `logo_url` | Put the logo file in `public/fellowships/`, then write its path here. | /fellowships/mfmcf.webp |
| `status` | `active`, or `inactive` to hide it from the site. | active |
| `notes` | For you only: never shown on the site. Things to confirm, where the data came from. | |

- Times can be short (`Sun 8am`, `Tue 6:30–8pm`). A time range is fine.
- Once a row has **meetings or a venue** filled in, its schedule is shown as confirmed. Rows
  left blank keep the sample schedule, which only shows in development and never in production.
- Empty cells never erase anything. A cell that's wrong (an unknown day, a link without https://) is
  skipped, and the terminal running `npm run dev` or `npm run build` says which row to fix.
- **Moving to Sanity later:** open `/studio/import` and upload this same file. Logos in
  `public/fellowships/` upload too, as long as the Studio is on the same site.

## Photos

Put the original photos in `Fellowship info/`, then run **`npm run photos`**. It makes web-sized copies
in `public/` and writes `content/photos.json` (both get committed; the originals don't need to be).

- **Fellowship photos:** `Fellowship info/Fellowship images/`. Name each file after the fellowship, by
  short name or full name: `CYF.jpg`, `Chapel Youth Fellowship.jpg`. More than one? Number them:
  `CYF 2.jpg`, `CYF 3.jpg`. The first is the main photo (cards and page header); all of them show
  under **Photos** on the fellowship's page. A file that matches no fellowship is listed in the terminal.
- **Site photos:** `Fellowship info/pictures/`. The home page uses `Hero image`, `find a fellowship`,
  `watch sermons`, `history` and `give`. To change one, replace the file with the same name and run
  the command again.
