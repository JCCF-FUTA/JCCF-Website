# Fellowship data

The site's fellowship directory comes from this file. Edit a fellowship below, or add a new one at the end,
then run `npm run fellowships` (it also runs on its own with `npm run dev` and `npm run build`). That rewrites
`content/fellowships.csv`, the file the site reads; don't edit the CSV by hand. Commit both files.

**How to write a fellowship**

- Start with `## SHORT NAME — Full name`. The short name is also the page address (`/fellowships/lcf`).
- Then one `Field: value` line per detail. Leave out what you don't know: an empty field never erases anything on the site.
- **About**, **History** and **Notes** can be several paragraphs: keep writing on the lines below, with a blank line between paragraphs.
- **Meetings**: one per line, day first: `- Sunday 8:00 AM Glorious Service`. Times can be short (`Tue 6pm`, `6:30–8pm`). Extra detail goes in brackets: `- Friday 11:00 PM Vigil (last Friday of the month)`.
- **Phone**: as they send it (`0803 364 6293`). Separate two numbers with `/`.
- **Instagram, Facebook, YouTube, TikTok, X, Telegram**: the full link, or just the handle (`@lcffuta`). A page *name* with spaces ("LCF FUTA") can't be turned into a link: put it in Notes until you have the link.
- **WhatsApp**: the full invite or channel link (`https://chat.whatsapp.com/…` or `https://whatsapp.com/channel/…`).
- **Logo**: put the file in `public/fellowships/` and write its path (`/fellowships/lcf.webp`).
- **Status**: `active`, or `inactive` to hide the fellowship.
- **Notes** are never shown on the site, but this repository is public, so anyone can read them on GitHub. Don't put bank details or private numbers here.

**Photos** go in `Fellowship info/Fellowship images/<short name>/` (any file names), then run `npm run photos`.

```
## ABC — Example Campus Fellowship
Status: active
About: One or two paragraphs about the fellowship.
History: When and how it started.
Meetings:
- Sunday 8:00 AM Glorious Service
- Tuesday 6:00 PM Bible Study
Venue: ABC Auditorium, FUTA Southgate
President: Full name
Phone: 0803 000 0000
Email: abcfuta@gmail.com
WhatsApp: https://whatsapp.com/channel/…
Instagram: @abcfuta
Facebook: https://www.facebook.com/abcfuta
YouTube: @abcfuta
TikTok: @abcfuta
X: @abcfuta
Telegram: @abcfuta
Website: abcfuta.org
Logo: /fellowships/abc.webp
Notes: What still needs confirming, and where the details came from.
```

## ALF — Abundant Life Fellowship
Status: active
About: Abundant Life Fellowship (ALF) is a Christian community under the Christ Apostolic Church Students’ Association (CACSA), FUTA. It is committed to seeking the lost and discipling them for Christ.

The fellowship provides an environment where believers can grow spiritually through prayer, Bible study, worship, evangelism and Christian service.

Its aims are to lead people to accept Jesus Christ as Lord and Saviour, to encourage the baptism and continuous experience of the Holy Spirit, to teach members the Word of God, to promote holiness and godly living, and to encourage consistent evangelism.

The fellowship runs through the Pastoral Council, Executive Council, Workers’ Committee and General Congregation, with subgroups responsible for its activities. Its programmes include Sunday services, prayer meetings, Bible studies, night vigils, retreats, evangelism and worship experiences.

Motto: “We are Favoured, Fruitful & Flourishing People!”
Meetings:
- Sunday 8:00 AM Sunday Service
- Tuesday 6:30 PM Bible Study
- Thursday 6:30 PM Prayer Meeting in front of the indoor games building, beside the volleyball court (North Gate)
Venue: Lifespring School, Apatapiti, South Gate
Phone: +234 814 642 9264 / +234 816 365 9231
Instagram: https://www.instagram.com/cacsafuta/
Facebook: https://www.facebook.com/cacsafuta
Notes: From ALF’s general secretary (WhatsApp, 7 Dec 2026). Phone numbers: general secretary, then assistant general secretary. Venue is for Sunday and Tuesday; the Thursday prayer meeting is at North Gate (in its meeting name). Facebook and Instagram given as @cacsafuta.

## ACCF — All Christian Campus Fellowship
Status: active
About: The student wing of All Christian Fellowship Ministry at FUTA. "A fellowship with a difference."

ACCF meets at two branches, Southgate and Westgate.
Meetings:
- Sunday 6:45 AM Glorious Service (Southgate branch)
- Sunday 8:00 AM Glorious Service (Westgate branch)
- Monday 6:30 PM Bible Study (Southgate branch)
- Monday 5:30 PM Bible Study (Westgate branch)
- Wednesday 6:30 PM Prayer Meeting (Southgate branch)
- Wednesday 5:30 PM Prayer Meeting (Westgate branch)
Venue: No 65, Apatapiti, FUTA South Gate, Akure
Email: accffutachapter@gmail.com
Instagram: @accffutaofficial
Facebook: https://www.facebook.com/accfinfuta
X: https://x.com/ACCFFUTA
Logo: /fellowships/accf.webp
Notes: Meetings for both branches, email, Instagram and new logo sent by the fellowship (3 Dec 2026). They gave the Facebook page as "Accf Futa" and a WhatsApp channel "ACCFFUTA OFFICIAL": ask for both links. Venue is the Southgate address from the Directory; ask for the Westgate address. Old email accffuta@yahoo.com and phone +234 706 278 0907 (old X bio) dropped.

## ASF — Anglican Student Fellowship
Status: active
About: Anglican Students' Fellowship (ASF), FUTA: "We are a chosen generation · God's own people." ASF is an apostolic pillar in the land of FUTA, ordained as a watchman for the move of God on campus. Its motto is "Restoring the ancient landmark."
History: ASF FUTA was founded in 1996, first to give Anglican students a home and to reach the whole student community with the ministry of reconciliation. Years ago it was one of the pillars in the fight against occultism on campus, and it has stood its ground ever since, carrying God's mandate for the land.
Meetings:
- Sunday 8:00 AM Glorious Service
- Tuesday 6:00 PM Bible Study
- Thursday 6:00 PM Prayer Meeting
Venue: ASF Glory Tabernacle, Iloyin Quarters, Apatapiti, FUTA Southgate
President: Samuel Amos Oluwaseyi
Phone: +234 803 364 6293
Email: asffuta@gmail.com
Instagram: https://www.instagram.com/asffuta/
Facebook: https://www.facebook.com/asffuta
YouTube: https://www.youtube.com/@asffuta
TikTok: https://www.tiktok.com/@asffuta
Website: https://asffuta.com.ng
Logo: /fellowships/asf.webp
Notes: Meetings, venue, about, history, president and social handles sent by the fellowship (26 Nov 2026). They gave @asffuta for TikTok, Facebook, Instagram and YouTube; the Directory had instagram.com/asffutang and facebook.com/Asffutang: check which links work. Phone, email and website are from the Directory: confirm. Also on Substack: @asffuta.

## APSM — Apply Praise Student Ministry
Status: active
About: Apply Praise Students' Ministry (APSM), FUTA is the student arm of Apply Praise Ministry International (headquarters: Jakande Estate, Oke-Afa, Isolo, Lagos), led by Apostle and Pastor (Mrs.) Olatunde. It exists to raise purposeful, godly leaders in Nigerian higher institutions: leaders who build purposeful families and raise spiritual, financial, moral and economic giants.

Vision: Building a strong spiritual fellowship.

Mission: Helping students fulfil their God-ordained destiny on earth through the discovery of their purposes.
History: APSM, FUTA started on 20 October 2011 with two members. It was the first student arm of Apply Praise Ministry in Nigeria, begun by the leading of the Holy Spirit with Tunde Akinade as its founding president. The ministry's leaders, Apostle and Pastor (Mrs.) Olatunde, were ordained through Bishop Felix Adejumo, founder of Agape Christian Ministries.
Meetings:
- Sunday 8:00–10:30 AM Glorious Service (1st Sunday: Anointing Service, 3rd Sunday: Variety Sunday, last Sunday: Just Praise)
- Tuesday 6:00–7:30 PM Bible Study
- Thursday 6:00–7:30 PM Prayer Meeting
Venue: APSM Auditorium, beside Ebunoluwa Lodge, Alaba Layout, Stateline, FUTA Southgate
Phone: +234 813 154 3425
Email: apsmfuta01@gmail.com
WhatsApp: https://whatsapp.com/channel/0029Vb33w1Q7tkjFFJj2A43B
Instagram: https://www.instagram.com/apsmfuta_/
Facebook: https://www.facebook.com/profile.php?id=100068667685391
TikTok: https://www.tiktok.com/@apsmfuta
Logo: /fellowships/apsm.webp
Notes: Meetings, venue, about, history, TikTok and WhatsApp channel sent by the fellowship ("APSM TO JCCF" document, Nov 2026). The Directory gave the venue as "Opp. Megateq Cafe, FUTA Southgate". Phone (their WhatsApp), email and Facebook are from the Directory: confirm.

## BSF — Baptist Student Fellowship
Status: active
About: Baptist Student Fellowship (BSF), FUTA: "The Joyous Family." The Household is known as The Potter's House: a place where destinies are moulded, shaped and defined.
History: BSF FUTA was established in 1992. The pioneers first met in classrooms at the FUTA Staff School, then moved to the Meteorology Lab, and later held services in the Great Hall. The early years were not easy, but God sustained the Household. Its first president was Bro. Ojewumi Emmanuel.

Building the first BSF Auditorium began in obedience to God's word to "push forth to get a land".
Meetings:
- Sunday 7:45 AM Glorious Service
- Monday 6:00 PM Bible Study
- Thursday 6:00 PM Victory Hour
Venue: BSF FUTA Auditorium, along Queens Hostel, Bayduk area, FUTA South Gate
Phone: 07044089924
Instagram: @bsffuta
Facebook: https://www.facebook.com/bsffuta
YouTube: @bsffuta
Logo: /fellowships/bsf.webp
Notes: History, meetings, venue, phone and social handles sent by the fellowship (3 Dec 2026). They wrote "existed for 35 years", but 1992 to 2026 is 34: left out until confirmed. New logo (Dec 2026). Website bsffuta.org did not load.

## CCF-NIFES — Campus Christian Fellowship – Nigeria Fellowship of Evangelical Students
Status: active
About: An interdenominational fellowship at FUTA, affiliated with the Nigeria Fellowship of Evangelical Students (NIFES). "The Destiny Moulding Place."
History: The Campus Christian Fellowship (CCF-NIFES), FUTA was founded on 22 November 1982, the very night FUTA began its academic activities. It started a spiritual movement in the university community, with a vision to raise students who know God, grow in their faith and become agents of transformation in their generation.

As an affiliate of NIFES, it has stayed committed to raising godly students through evangelism, discipleship, Bible studies, prayer meetings and leadership development, giving students a place to grow spiritually, develop their God-given potential, build godly relationships and pursue academic excellence.

From its humble beginning in 1982, the fellowship has seen many generations of students (it is now in its 40th generation) and has kept a legacy of raising leaders who influence their spheres of society for Christ.
Meetings:
- Sunday 8:00 AM
- Monday 6:30 PM
- Friday 6:30 PM
Venue: Camp David Auditorium, opposite FUTA North Gate, beside MTN Mast, Road 5 Street
Phone: 0802 059 3874 / 0707 109 7355
Instagram: https://www.instagram.com/ccfnifesfuta/
Facebook: https://www.facebook.com/ccfnifes
YouTube: https://www.youtube.com/@ccfnifesfuta
TikTok: https://www.tiktok.com/@ccfnifesfuta
X: https://x.com/ccfnifesfuta
Website: https://linktr.ee/ccfnifesfuta
Logo: /fellowships/ccf-nifes.webp
Notes: Meetings, venue, history and phones sent by the fellowship (Dec 2026); ask what each meeting is called. They listed a Telegram "CCF-NIFES channel": ask for the link. Logo: the CCF crest and the NIFES mark side by side (sent 4 Dec 2026). Facebook, YouTube, TikTok and Linktree are from the Directory: confirm. Alumni: ccfnifesalumni.org.

## CYF — Chapel Youth Fellowship
Status: active
About: Chapel Youth Fellowship (CYF), FUTA is the youth arm of the Chapel of Faith, Federal University of Technology, Akure. It is an interdenominational fellowship of students, young staff and children of staff. Its vision is to build a living fellowship where members grow in the knowledge of Christ, academic excellence abounds, and service to God is rendered in love and unity while reaching out to the lost. It raises well-equipped followers of Christ through preaching, teaching, Bible study, discipleship, evangelism, prayer meetings and academic tutorials. Its motto is "Together We Shall Stand."
History: Chapel Youth Fellowship (CYF), FUTA is the youth arm of the Chapel of Faith, FUTA. It was formed after 1998, when most student fellowships left the Chapel, creating a need for a fellowship for its young members. The first meeting held in May 2000, and the fellowship fully began in 2001 with Bro Moses Waya as its first president. After early struggles, it grew steadily, and today it runs Discipleship and Foundation classes, Bible study, prayer and evangelism. It has existed for about 26 years, through roughly 20 generations of executives.
Meetings:
- Sunday 9:00 AM–12:00 PM Sunday Service
- Sunday 5:00–7:00 PM Discipleship
- Tuesday 6:00–8:00 PM
- Friday Unit Meetings
Venue: Chapel of Faith, New Auditorium, Obanla, FUTA
Phone: +234 706 120 0910 / +234 808 041 9205
Instagram: https://www.instagram.com/officialcyffuta/
YouTube: https://www.youtube.com/@cyffuta
Logo: /fellowships/cyf.webp
Notes: About, history, meetings, venue, phones and Instagram sent by the fellowship (25 Nov 2026). Discipleship (5–7 PM) was sent without a day; it's listed under Sunday: confirm. Facebook page is "CYF FUTA": add the link when known. YouTube @cyffuta is from the Directory: confirm.

## CSF-FOLC — Charismatic Student Fellowship – Fountain of Life Community
Status: active
About: Charismatic Students' Fellowship, Fountain of Life Community, FUTA. "Springing waters from the throne of God."
Meetings:
- Sunday 9:00 AM
- Tuesday 6:00 PM
- Saturday 6:00 PM
Venue: CSF Auditorium, Progressive Community, Ipinsa, FUTA North Gate, Akure
Phone: +234 906 034 4726
Email: csffolc.futa@gmail.com
Instagram: https://www.instagram.com/csffolc/
Facebook: https://www.facebook.com/csffolc
Logo: /fellowships/csf-folc.webp
Notes: Sunday time confirmed by Nov 2026 Facebook posts. From the fellowship's public pages (JCCF FUTA Fellowship Directory, Nov 2026); not yet confirmed by the fellowship.

## CSU — Cherubim and Seraphim Church Unification Campus Fellowship
Status: active
About: Cherubim and Seraphim Church Unification Campus Fellowship (CSU), FUTA is a student fellowship where young people of the Aladura (white garment) movement are equipped for ministry and filled with passion and zeal for God's work.
History: CSU FUTA was established in 1984 and is located at Apatapiti, FUTA Southgate.
Meetings:
- Sunday 9:00 AM Sunday Service
- Wednesday 6:00 PM Bible Study
- Friday 6:00 PM Holy Ghost Service
Venue: Apatapiti, FUTA Southgate
Email: csufuta@gmail.com
Instagram: https://www.instagram.com/csu_futa_chapter/
Facebook: https://www.facebook.com/csufuta
YouTube: https://www.youtube.com/@csunificationfutachapter7321
X: https://x.com/csu_futa
Logo: /fellowships/csu-logo.webp
Notes: Meetings, about, history, email and social handles sent by the fellowship (Nov 2026). Venue is only "Apatapiti, FUTA Southgate": ask for the exact address. No phone yet.

## CASOR — Christ Ambassador Student Outreach
Status: active
About: The student arm of the Assemblies of God Church at FUTA. "A place where everybody is somebody and Jesus Christ is Lord."

Our mission: a balanced worship, fellowship, discipline and witness; to call others to Christ; and to see individuals and groups grow and succeed for the purpose of service.

Motto: “Be reconciled to God” (2 Corinthians 5:20).
History: CASOR FUTA was established in 1998.

Its constitution is founded on supreme provisions that bind each succeeding administration together. It sets out the person and claim of Jesus Christ under the guiding hand of the Holy Spirit.

CASOR FUTA serves as a guide to all CASOR members in the FUTA chapter.
Meetings:
- Sunday 8:00 AM
- Monday 6:30 PM
- Thursday 6:30 PM
Phone: +234 903 214 9974
Instagram: https://www.instagram.com/casorfuta1/
Facebook: https://www.facebook.com/casorFUTA
TikTok: https://www.tiktok.com/@casor.futa
Logo: /fellowships/casor.webp
Notes: History, mission, motto, service days and times from CASOR’s general secretary (WhatsApp, 6 Dec 2026); service names and venue not given. They also listed a YouTube channel "CASOR FUTA" with no link: add it in the youtube column once known. Also @casorfuta on Instagram. Website casorfuta.com did not load.

## CACCF — Christ Apostolic Church Campus Fellowship
Status: active
About: Christ Apostolic Church Campus Fellowship, FUTA: "The Fellowship of the Giants in the Lord."

CACCF has two auditoriums: South Gate (behind R. Adejuyigbe Shopping Complex, Peace Avenue) and Westgate (Iloyin Quarters, FUTA Westgate, Akure).
Meetings:
- Sunday 7:00–10:00 AM Glorious Service
- Tuesday 5:30–7:00 PM Evangelism (every other week)
- Wednesday 6:30–8:30 PM Miracle and Revival Hour
- Friday 6:30–8:30 PM Bible Study
Venue: CACCF South Gate Auditorium, behind R. Adejuyigbe Shopping Complex, Peace Avenue, FUTA South Gate, Akure
Phone: +234 706 644 8100
Email: caccffuta@gmail.com
Facebook: https://www.facebook.com/caccffuta
YouTube: https://www.youtube.com/@caccffuta
TikTok: https://www.tiktok.com/@caccffuta
X: https://x.com/caccffuta_
Website: https://caccffuta.org
Logo: /fellowships/caccf.webp
Notes: Meetings and both auditorium addresses sent by the fellowship (25 Nov 2026). The Westgate auditorium is in About because the venue field takes one address. Instagram caccffuta is listed on Facebook but the page is unavailable. Phone, email and other links are from the Directory: confirm.

## CFi — Christian Fellowship International
Status: active
About: The campus arm of Church of God Mission International, founded by Archbishop Benson Idahosa. FUTA Chapter.
Venue: The City of Refuge (The CORe), beside Lion Fitness Centre, FUTA Southgate, Akure
Instagram: https://www.instagram.com/cfifutamedia/
Telegram: https://t.me/cfipodcast
Logo: /fellowships/cfi.webp
Notes: Meeting times not posted publicly. Telegram is their podcast channel. From the fellowship's public pages (JCCF FUTA Fellowship Directory, Nov 2026); not yet confirmed by the fellowship.

## ESM — ECWA Student Ministry
Status: active
About: ECWA Students Ministry (ESM), FUTA Chapter: "Living in God's word · Life in the Holy Spirit." Its vision and mission is to thoroughly disciple, motivate, develop and equip students and graduates for global evangelization, as it strengthens ECWA departments and churches.

Motto: "Equipping the saints for service" (Ephesians 4:11–12).
History: ECWA Students Ministry was established and inaugurated on 19 April 1992 at the ECWA International Headquarters in Jos, Plateau State. It was created to unify campus fellowships, nurture young believers academically and spiritually, and keep students from drifting away from the church during their school years.

ESM FUTA was established in November 2006.
Meetings:
- Sunday 8:00 AM Sunday Service
- Monday 6:00–8:00 PM Bible Study
- Thursday 6:00–8:00 PM Prayer Meeting
Phone: +234 810 935 5298 / +234 913 527 4057
Instagram: https://www.instagram.com/esmfuta/
Logo: /fellowships/esm.webp
Notes: Meetings, history, motto, vision and phones sent by the fellowship (Nov 2026). Venue not sent yet: ask. Photos are in the "ECWA" folder.

## FSF — Foursquare Student Fellowship
Status: active
About: Foursquare Student Fellowship, FUTA: "A Place of Discovery."
Meetings:
- Sunday 8:00 AM Sunday Service
- Monday 6:00 PM Prayer
- Wednesday 6:00 PM Bible Study
- Saturday 4:00 PM Evangelism
Instagram: https://www.instagram.com/fsffuta/
Telegram: https://t.me/fsffutaudios
Notes: Venue not posted publicly. Also @fsffutanorthgate on Instagram. No logo yet (only a theme graphic, "The House of the Lord, 30th generation"). From the fellowship's public pages (JCCF FUTA Fellowship Directory, Nov 2026); not yet confirmed by the fellowship.

## GSF — Gofamint Student Fellowship
Status: active
About: Gofamint Students' Fellowship, FUTA Chapter. "Raising Godly Gems" since 1982.
Meetings:
- Sunday 7:45 AM
- Tuesday 5:45 PM
- Friday 5:45 PM
Venue: GSF Excellence Cathedral, Apatapiti, FUTA Southgate
Instagram: https://www.instagram.com/gsf_futa/
Facebook: https://www.facebook.com/profile.php?id=100068437966131
Telegram: https://t.me/gsffutamessages
Logo: /fellowships/gsf.webp
Notes: Venue and meeting times sent by the fellowship (25 Nov 2026). About text and social links are from their public pages (Directory, Nov 2026): confirm. "Since 1982" is from the logo. Phone not supplied yet.

## HCF — Holiness Campus Fellowship
Status: active
About: Holiness Campus Fellowship, FUTA: "Raising a generation for the Lord."
Instagram: https://www.instagram.com/hcf_futa/
Logo: /fellowships/hcf.webp
Notes: Very little online activity. Meeting times and venue not posted publicly. From the fellowship's public pages (JCCF FUTA Fellowship Directory, Nov 2026); not yet confirmed by the fellowship.

## LCF — Life Campus Fellowship
Status: active
About: FUTA Life Campus Fellowship (LCF) draws its spiritual heritage from Life Bible Church, also known as Harvest of Nations, under Senior Pastor M. K. Adaramola. Its mandate is "Building Right Handlers of the Word of Truth": raising believers who are grounded in Scripture, equipped for Christian service and ready to bring godly influence to the Church and society.
History: LCF was established in 2010, out of a spiritual burden and a vision to build a vibrant Christian community at FUTA. What began as the conviction of its pioneer president became a shared vision when two other students took up the same burden.

The first meeting held in an ordinary classroom, with only the three pioneers present. Small in number and resources, the fellowship was built on faith, prayer, Bible teaching and commitment to God's Kingdom, a culture that puts spiritual depth ahead of numbers.

Over the years it has kept a steady pattern of Sunday Glorious Service, Tuesday Bible Study and Thursday Hour of Dominion, alongside prayer meetings, evangelistic outreaches and discipleship.
Meetings:
- Sunday 7:50–10:30 AM Glorious Service
- Tuesday 6:30–8:00 PM Bible Study
- Thursday 6:30–8:00 PM Hour of Dominion
- Friday 12:00–3:00 AM A Night with Jesus (last Friday of the month)
Venue: LCF Auditorium, beside Grace Lodge, Stateline Road, FUTA Southgate, Akure
Phone: +234 811 081 9872 / +234 704 301 0501
WhatsApp: https://chat.whatsapp.com/B50HXM89ddBISj28HOsACs
Instagram: https://www.instagram.com/lcffuta/
Logo: /fellowships/lcf.webp
Notes: Meetings, venue, phones, about and history sent by the fellowship (Nov 2026). Facebook page is "LCF FUTA": add the link when known. WhatsApp group link is from the Directory: confirm. "A Night with Jesus" was sent as "last Friday, 12:00–3:00 AM": confirm whether that is Thursday night or Friday night.

## MCF — Methodist Campus Fellowship
Status: active
About: Methodist Campus Fellowship (MCF), FUTA: "Abundant life family · God's battle axe · Envoy of God's presence."

MCF is not only for Methodist members. It takes the Gospel to the campus, reconciles souls to God and establishes them firmly in the church, according to John 7:38: "Out of his belly shall flow rivers of living water."
History: In 1996, at the Methodist Campus Fellowship National Conference held at Obafemi Awolowo University, a burden was laid on the hearts of Methodist youths across Nigerian campuses. Methodist students were leaving the church for other fellowships, social groups and sometimes destructive paths, because there was no Methodist presence on their campuses.

A vision was born: to reach Methodist students, take the Gospel beyond the walls of the church, and build a fellowship where young people could encounter Christ, grow in sound biblical doctrine and stay rooted in their Methodist faith.

Bro. Akinwale Oluwafemi Oke was given the assignment to establish the fellowship at FUTA. Bro. Francis Adebayo embraced the burden, Mr. P. S. Ola (now Prof. P. S. Ola) gave counsel and prayers, and Bro. Babazanna Adebayo joined them. On 22 February 1996, a small gathering of believers became Methodist Campus Fellowship, FUTA. Thirty years on, generations of lives have been touched for Christ.
Meetings:
- Sunday 8:00–10:30 AM Glorious Service
- Monday 6:30–8:00 PM Bible Study
- Wednesday 6:30–8:00 PM Restoration Hour
- Friday 11:00 PM Vigil (last Friday of the month)
- Saturday 6:00–7:00 AM Hall Meetings
Venue: MCF Auditorium, along Deeper Life Junction, opposite Hillcrest Lodge
Phone: +234 703 513 4403
Instagram: https://www.instagram.com/mcffuta/
Facebook: https://www.facebook.com/profile.php?id=100064588576343
YouTube: https://www.youtube.com/@mcffutachapter
Telegram: https://t.me/mcffuta
Logo: /fellowships/mcf.webp
Notes: Meetings, venue, history, YouTube and Telegram sent by the fellowship (25 Nov 2026). Their text quotes "Jeremiah 7:38"; the verse is John 7:38, corrected here: confirm with them. Phone and Facebook are from the Directory: confirm. The Directory gave the venue as "Along Deeper Life camp ground, FUTA North Gate".

## MFMCF — Mountain of Fire and Miracles Campus Fellowship
Status: active
About: Mountain of Fire and Miracles Campus Fellowship (MFMCF), FUTA Chapter is the campus arm of Mountain of Fire and Miracles Ministries: "the Eagles fellowship", "The True Worshippers Generation." It exists to spread the gospel of Jesus Christ, train believers in spiritual warfare and in the baptism of the Holy Spirit, and encourage holy, balanced and fruitful Christian living.
History: MFMCF FUTA celebrated its 25th anniversary from 30 June to 6 July 2025.
Meetings:
- Sunday 8:00 AM
- Tuesday 6:00 PM
- Thursday 6:00 PM
- Saturday 7:00 AM Power Must Change Hands (first Saturday of the month)
Venue: Eagles Auditorium, FUTA Northgate
Phone: +234 906 418 6783
Instagram: https://www.instagram.com/mfmcffutachapter/
Facebook: https://www.facebook.com/profile.php?id=100067345886936
YouTube: https://www.youtube.com/@mfmcffuta4816
Logo: /fellowships/mfmcf-logo.webp
Notes: Venue and meetings sent by the fellowship (25 Nov 2026), plus the first-Saturday "Power Must Change Hands" (sent as "Power much change hands": check the spelling). About is from their constitution's aims; phone is the contact line at the end of the constitution and the 25th anniversary is from the 24th-generation General Secretary's tenure report: confirm. Social links are from the Directory: confirm. Website mfmcffuta.com.ng did not load.

## NLCF — New Life Campus Fellowship
Status: active
About: New Life Campus Fellowship, FUTA: "Home of the Prestigious."
Meetings:
- Sunday 8:00 AM
- Tuesday 6:00 PM Bible Study
- Friday 6:00 PM Destiny Clinic
Venue: Behind Redemption Lodge, Apatapiti, FUTA Southgate, Akure
Instagram: https://www.instagram.com/nlcffuta/
Facebook: https://www.facebook.com/xx19000
YouTube: https://www.youtube.com/channel/UCLnMdMs6_C19-uJZxJE8ASQ
Logo: /fellowships/nlcf.webp
Notes: From the fellowship's public pages (JCCF FUTA Fellowship Directory, Nov 2026); not yet confirmed by the fellowship.

## RCF — Redeemed Christian Fellowship
Status: active
About: Redeemed Christian Fellowship, FUTA Chapter. "A place where good things never cease."
Meetings:
- Sunday 7:50 AM Sunday School
- Sunday 9:00 AM Sunday Service
- Monday 6:00 PM Brothers' and Sisters' Meeting
- Monday 6:30 PM Bible Study
- Wednesday 6:30 PM Prayer Meeting
Email: rcffuta@gmail.com
Instagram: https://www.instagram.com/rcffuta/
Facebook: https://www.facebook.com/rcffuta
Telegram: https://t.me/rcffuta
Website: https://rcffuta.com
Logo: /fellowships/rcf.webp
Notes: Times from rcffuta.com. Venue not posted publicly. Also has a WhatsApp channel (no link found). From the fellowship's public pages (JCCF FUTA Fellowship Directory, Nov 2026); not yet confirmed by the fellowship.

## RhemaCF — Rhema Campus Fellowship
Status: active
About: Rhema Campus Fellowship, FUTA: "A place where we raise a people of power and praise with an addiction to the Word of God."
Meetings:
- Tuesday 6:00 PM Connect Service
- Thursday 6:30 PM Digest Service
Venue: After Embassy Hostel, FUTA South Gate, Akure
Instagram: https://www.instagram.com/rhemacffuta/
Telegram: https://t.me/rhemacf
Logo: /fellowships/rhemacf.webp
Notes: Sunday service not in their bio: ask. Old blog rhemafuta.wordpress.com. From the fellowship's public pages (JCCF FUTA Fellowship Directory, Nov 2026); not yet confirmed by the fellowship.

## SUCF — Scripture Union Campus Fellowship
Status: active
About: Scripture Union Campus Fellowship (SUCF), FUTA.
History: SUCF FUTA has existed for 24 years.
Meetings:
- Thursday 6:00 PM
- Sunday 5:00 PM
Venue: Chapel of Faith, Old Auditorium, behind the Main CBT Centre, Obanla, Northgate, FUTA
Phone: 0903 268 8501
Email: sucffuta.ak@gmail.com
Instagram: @sucffutagroup
Logo: /fellowships/sucf.webp
Notes: Meetings, venue, phone, email, Instagram, years of existence and logo sent by the fellowship (4 Dec 2026). They gave Facebook as "sucf futa" and Telegram as "SUCF FUTA GROUP": ask for the links. Ask for an About paragraph and what each meeting is called. Their account number is in the original message (kept out of this public file).

## TACESF — The African Church Evangelical Students Fellowship
Status: active
Notes: Nothing found online for the FUTA chapter. National body: tacef.life. From the fellowship's public pages (JCCF FUTA Fellowship Directory, Nov 2026); not yet confirmed by the fellowship.

## TACSFON — The Apostolic Church Student Fellowship of Nigeria
Status: active
About: The student arm of The Apostolic Church Nigeria, FUTA Chapter.
Meetings:
- Sunday 8:00 AM Sunday Service
- Tuesday 6:00 PM Bible Study
- Thursday 6:00 PM Prayer Meeting
Venue: TACSFON FUTA, Glory Tabernacle, opposite FUTA North Gate, Akure
Logo: /fellowships/tacsfon.webp
Notes: Venue and meetings sent by the fellowship (3 Dec 2026), and a new logo. They gave Facebook "TACSFON FUTA", Instagram "TACSFONFUTA CHAPTER" and YouTube "TACSFON FUTA" as names: ask for the links. Phone 07036128520 is from the national directory (may be outdated): confirm.

## WCF — Winners’ Campus Fellowship
Status: active
About: Winners' Campus Fellowship, FUTA: "Destiny Moulding Place." A family growing in faith, character and purpose, where students come to worship, learn and be shaped for destiny. Whether you are new on campus or have been here for years, there is a place for you. WCF belongs to Youth Alive, the youth movement of Living Faith Church Worldwide (Winners Chapel International).
Meetings:
- Sunday 8:00 AM Sunday Service
- Wednesday 6:00 PM
- Friday 6:00 PM
Venue: Adjacent Rebooth Lodge, Apatapiti, FUTA Southgate, Akure
Phone: +234 810 523 0988
Email: wcffuta@gmail.com
Instagram: https://www.instagram.com/wcffuta/
Facebook: https://www.facebook.com/profile.php?id=100064768714081
YouTube: https://www.youtube.com/@WCFFUTA-MEDIA
Telegram: https://t.me/wcf_futa_messages
Website: https://wcf-futa.vercel.app
Logo: /fellowships/wcf.webp
Notes: The fellowship pointed to its website for details (Dec 2026): about, meetings and venue are from wcf-futa.vercel.app. Facebook once said "Behind Embassy Lodge, FUTA South Gate"; the website's address is used. Phone, email and social links are from the Directory: confirm.
