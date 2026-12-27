# Blog Website — V5 Final (Firebase + DP + Forest + Snow)

Anyone can upload a blog with a profile name and DP. No Google login,
no password, no phone/email verification. Blogs, banners, DPs and
comments are saved in Firebase Realtime Database, visible to everyone.

## What is new in V5

- **Forest green corrected**: saturation back to original soft green.
  Only few green effects in background, hero, chips, tabs and buttons.
- **Snow on search bar corrected**: thin irregular snow line on the top
  edge, like Google winter search bar. No white plate look.
- **Glass blur reduced to 75%**: bottom floating bar 20px -> 15px,
  profile/write/search panels 28px -> 21px, settings 24px -> 18px.
  Background behind glass looks clearer, still blurred.
- **144Hz smoothness**: animations use GPU transform/opacity only.
  No animated backdrop blur, no animated shadow, snow has no heavy
  shadow and runs near 60fps so UI animation gets full display Hz.
  Panel morph is faster: 720ms -> 520ms.
- **Blog opening animation**: title, DP line, banner and text rise
  smoothly one by one when any blog page opens.
- **Latest blog first**: newest blog always on top with Latest badge,
  then Next latest list.
- **More upload categories**: Technology, Lifestyle, Fitness, Travel,
  Food & Cooking, Education, Business & Money, Health, Sports,
  Entertainment, Nature, Photography, and Other.
  Choosing Other lets you write your own category name, for example
  Bikes. It then appears as a tab on Home.
- **Save star fixed**: star flies to Saved button, not Profile.
  Saved count number shows beside Saved on top bar and bottom bar.

## Upload V5 on GitHub

Replace only 3 files: `index.html`, `style.css`, `app.js`.
The `images` folder is already on GitHub, do not upload it again.
After uploading, press Ctrl+Shift+R on computer. On phone, close the
website tab and open again, or clear site cache if old version shows.

## Firebase

Project: **full-stack-blog--website**. Config is inside `app.js`.
Realtime Database Rules: see `firebase-rules.json`, already published.
No Rules change needed for V5. Banner and DP images are compressed in
the browser and saved in the database, free plan is enough.

## How users use it

- **Profile**: Profile button -> tap round photo for DP -> name ->
  phone/email optional -> Save profile
- **Upload blog**: + Write -> title, category, banner, blog -> Publish
- **Other category**: Category -> Other -> write your category name
- **Admin**: Profile -> Admin panel -> admin password
- **Snow on/off**: Settings -> Snow effect switch below theme options

## Honest security note

Admin password locks the admin panel screen. With no login, database
rules allow public writing, so a technical person could write to the
database directly. Phone/email are not shown on blogs, but are stored
in the public database, so they are optional.
