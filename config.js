// Edit these to match your club.
window.CLUB_CONFIG = {
  clubName: "SUP'COM IEEE SB",                   // big title on the launch pad
  tagline: "A JOURNEY THROUGH THE NOOSPHERE",    // small line under the title

  // Picture painted on the rocket body. Put the image next to index.html and write its name here.
  // A squarish emblem is shown upright with bannerText under it; a wide banner (about 3:1) is
  // painted along the body instead. Leave bannerImage "" to paint only bannerText.
  bannerImage: "logo-emblem.png",
  bannerText: "SUP'COM",

  breachText: "",                                // optional big text when the rocket breaks through ("" = none)

  // Flag on the rocket's left pole (the right pole carries the Palestinian flag).
  // flagLeftCrop = part of the image to use: [x, y, width, height] as fractions (here: just the "SUP'COM" word).
  flagLeftImage: "supcom-logo.webp",
  flagLeftCrop: [0, 0, 1, 0.505],

  secondsPerPhoto: 0,                            // 0 = automatic (slower with few photos, faster with many)
};
