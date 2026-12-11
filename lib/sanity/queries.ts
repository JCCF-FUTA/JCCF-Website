/** GROQ queries. Each projects documents into the shapes in lib/types.ts. */

const img = (field: string) =>
  `${field}{ "url": asset->url, "alt": coalesce(alt, ""), "lqip": asset->metadata.lqip, "width": asset->metadata.dimensions.width, "height": asset->metadata.dimensions.height }`;

export const fellowshipFields = `
  "id": _id, "slug": slug.current, name, shortName, "type": coalesce(type, "fellowship"), description, history,
  "meetings": coalesce(meetings[]{ day, time, label }, []), "meetingDays": [], venue, mapUrl, presidentName,
  phone, email, whatsapp, instagram, facebook, youtube, tiktok, x, telegram, website, ${img('logo')}, ${img('image')},
  "photos": select(defined(image.asset) => [${img('image')}], []) + coalesce(photos[]{ "url": asset->url, "alt": coalesce(alt, ""), "lqip": asset->metadata.lqip, "width": asset->metadata.dimensions.width, "height": asset->metadata.dimensions.height }, []),
  "status": coalesce(status, "active")`;

export const FELLOWSHIPS_QUERY = `*[_type == "fellowship" && status != "inactive"] | order(name asc){ ${fellowshipFields} }`;
export const FELLOWSHIP_COUNT_QUERY = `count(*[_type == "fellowship" && status != "inactive"])`;
export const FELLOWSHIP_QUERY = `*[_type == "fellowship" && slug.current == $slug][0]{ ${fellowshipFields} }`;

const photo = `{ "url": asset->url, "alt": coalesce(alt, ""), "lqip": asset->metadata.lqip, "width": asset->metadata.dimensions.width, "height": asset->metadata.dimensions.height }`;

/** Lists (cards, calendar, Past Programmes) get the first photo and a count, not the whole album. */
export const programmeFields = `
  "slug": slug.current, title, kind, theme, start, end, "allDay": coalesce(allDay, false), venue, mapUrl, summary, body,
  ${img('flyer')}, "ministers": ministers[]{ name, role, ${img('photo')} }, featured, relatedVideoIds, series,
  "firstPhoto": photos[0]${photo}, "photoCount": count(photos)`;

export const PROGRAMMES_QUERY = `*[_type == "programme"] | order(start asc){ ${programmeFields} }`;

export const LEADERS_QUERY = `*[_type == "leader"] | order(coalesce(order, 99) asc){
  name, office, "group": coalesce(group, "executive"), department, level, ${img('photo')}, quote, "order": coalesce(order, 99) }`;

/** Every Household Executive generation, newest first. Public fields only (no contact details exist on them). */
export const GENERATIONS_QUERY = `*[_type == "executiveGeneration" && defined(number) && !(_id in path("drafts.**"))] | order(number desc){
  number, name, session, theme, "isCurrent": coalesce(isCurrent, false),
  "members": coalesce(members[defined(office) && defined(fullName)]{ office, fullName, fellowship, shortBio, ${img('photo')} }, []) }`;

/** The fellowship registration guide (/join-jccf), a singleton. */
export const JOIN_GUIDE_QUERY = `*[_id == "joinGuide"][0]{
  intro, timing, "requirements": requirements[]{ _key, title, "items": coalesce(items, []) },
  "steps": steps[]{ _key, title, "body": coalesce(body, []), illustration, "documents": coalesce(documents, []) },
  "faq": faq[defined(question) && defined(answer)]{ _key, question, answer },
  applicationWindow, whereToApply, universityRegistration, renewal }`;

export const OFFICE_ORDER_QUERY = `*[_id == "officeOrder"][0].offices[defined(office)]{ office, alsoCalled }`;

/** Category, or (before the blog migration has run) the old type mapped to one. */
const postCategory = `coalesce(category, select(type == "devotional" => "devotional", type == "blog" => "article", "news"))`;
/** Body pictures need their URL and size fetched; scripture, pull quote and YouTube blocks come as they are. */
const postBody = `body[]{ ..., _type == "image" => { ..., "url": asset->url, "lqip": asset->metadata.lqip, "width": asset->metadata.dimensions.width, "height": asset->metadata.dimensions.height } }`;
export const postFields = `"slug": slug.current, title, "category": ${postCategory}, "date": coalesce(date, _createdAt), excerpt, author, authorRole,
  "featured": coalesce(featured, false), ${img('image')}`;
/** Lists (blog grid, related posts, RSS) don't need the body. */
export const POSTS_QUERY = `*[_type == "post" && defined(slug.current)] | order(date desc){ ${postFields} }`;
export const POST_QUERY = `*[_type == "post" && slug.current == $slug][0]{ ${postFields}, ${postBody} }`;

export const UNITS_QUERY = `*[_type == "unit"] | order(name asc){ name, summary, "icon": coalesce(icon, "groups") }`;

export const GALLERY_QUERY = `*[_type == "galleryAlbum"] | order(date desc){
  "slug": slug.current, title, date, ${img('cover')}, "images": images[]{ "url": asset->url, "alt": coalesce(alt, ""), "lqip": asset->metadata.lqip, "width": asset->metadata.dimensions.width, "height": asset->metadata.dimensions.height }, telegramPost }`;

/** The date a sermon shows and sorts by (lib/sermons/dates.ts): preached, else its programme's date, else added. */
const SHOWN_DATE = `coalesce(datePreached, programme->start, date)`;
const sermonFields = `"slug": slug.current, title, "date": ${SHOWN_DATE}, "uploaded": date, datePreached, preacher, series, "programme": programme->{ "slug": slug.current, title },
  scripture, summary, youtubeId, audioUrl, audioSizeMb, durationSec, ${img('thumbnail')}, telegramPost, notes`;
export const SERMONS_QUERY = `*[_type == "sermon" && defined(slug.current)] | order(${SHOWN_DATE} desc){ ${sermonFields} }`;
export const SERMON_QUERY = `*[_type == "sermon" && slug.current == $slug][0]{ ${sermonFields} }`;

/** One programme with everything its page shows after it ends: recap, photos, recording, and its sermons
 * (those uploaded with this programme picked, plus any linked from the programme in the Studio). */
export const PROGRAMME_QUERY = `*[_type == "programme" && slug.current == $slug][0]{ ${programmeFields},
  "recap": recap[]{ ..., _type == "image" => { ..., "url": asset->url, "lqip": asset->metadata.lqip, "width": asset->metadata.dimensions.width, "height": asset->metadata.dimensions.height } },
  "photos": photos[]${photo}, telegramAlbumLinks, recordingUrl,
  "relatedSermons": *[_type == "sermon" && defined(slug.current) && (programme._ref == ^._id || _id in coalesce(^.relatedSermons[]._ref, []))] | order(${SHOWN_DATE} asc){ ${sermonFields} } }`;

export const SITE_SETTINGS_QUERY = `*[_id == "siteSettings"][0]{
  "isLive": coalesce(isLive, false), liveVideoId, liveTitle, "featuredProgrammeSlug": featuredProgramme->slug.current,
  whatsappChannel, email, phone, address, mapUrl, "socials": coalesce(socials, {}), stats, liveWindows, pinnedVideoId,
  "instagramPosts": instagramPosts[]{ url, ${img('image')} } }`;

export const GIVE_SETTINGS_QUERY = `*[_id == "giveSettings"][0]{ bankName, accountName, accountNumber }`;
