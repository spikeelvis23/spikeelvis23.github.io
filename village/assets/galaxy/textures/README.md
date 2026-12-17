# Real planet textures (optional)

Drop photo-real textures here and the galaxy uses them instead of the code-drawn ones.
Then create `manifest.json` in this folder, for example:

    {
      "home": "earth-day.jpg",
      "homeNight": "earth-night.jpg",
      "planet": ["mars.jpg", "rocky-1.jpg"],
      "giant": ["jupiter.jpg", "neptune.jpg"],
      "asteroid": ["moon.jpg"],
      "star": "sun.jpg"
    }

All images must be equirectangular (2:1, for example 2048×1024), as JPG or WebP. Keep each one under about 1.5 MB so it loads fast over Tailscale.

## Where to get them
- Free real planets: Solar System Scope textures (CC BY 4.0, credit "Solar System Scope"): Sun, Mars, Jupiter, Neptune, the Moon and more, at 2K.
- Free real Earth for Nyota: NASA "Blue Marble" (day) and "Black Marble" (city lights at night). Both are public domain.
- Cyberpunk versions: generate them in Higgsfield with this prompt, then save to this folder:
  "Seamless equirectangular 2:1 planet surface texture map, photoreal live-action sci-fi, [ocean world with neon megacity grids / rust desert with glowing mining scars / violet gas giant with storm bands], orbital satellite photograph, NASA-style lighting-neutral albedo, no shadows, no text, no stars, 4k"
