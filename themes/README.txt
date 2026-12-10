THEMES FOR THE HD VERSION
=========================

The HD version draws the pumpkin, its eyes and the visitors (witch, spider,
ghost, cat, mummy, monster, candy) from pictures, and plays some sounds from
files. A theme is a folder of those files. "base" is the built-in theme, made
from the original C128 graphics and sounds. Your own themes go next to it:

    themes/base/
    themes/My Spooky Theme/

A theme only needs the files it changes: anything missing comes from base.

1. Make a folder here and put your pictures and sounds in it, named as below.
   Pictures: PNG, JPG, GIF, WebP, AVIF, SVG or BMP. Sounds: MP3, WAV, OGG,
   Opus, M4A/AAC, FLAC or WebM.

2. Run the script for your computer, so the page knows about the files:

     Windows:  double-click  make-themes.bat
     macOS:    double-click  make-themes.command
               (the first time: right-click > Open, or in Terminal run
                chmod +x make-themes.command)
     Linux:    python3 make-themes.py

3. Open (or reload) hd/index.html and choose the theme at the bottom left.
   Run the script again whenever you add, remove or rename a theme's files.

PICTURES

  background      covers the whole screen (cropped to fit)
  pumpkin         the pumpkin, with a transparent background and transparent
                  eyes, nose and mouth
  pumpkin-back    the same size as pumpkin: what shows through its holes
                  (behind the eyes)

  Sprite sheets: each picture holds all the frames of an animation side by
  side, and its name ends with the number of frames. For example witch4.png
  (or "witch 4.png") is four frames, each a quarter of the picture's width.
  No number means a single frame.

  eye             4 frames, used by state rather than played in order:
                    1 normal   2 flashing pupil   3 red   4 red, flashing pupil
                  The eye moves within the pumpkin's eye holes.
  witch           flies across behind the pumpkin
  spider          2 frames, swapped each time it moves up its thread
  ghost           tinted a random colour each time it appears
  cat, mummy, monster
                  walk across the bottom of the screen
  candy a ... candy z
                  falling candy, each a different picture (candy a.png,
                  candy b.png, ... ; these may have frames too: candy a3.png)

  Pictures are drawn at the same scale as the theme's background, so draw
  them at the size they should appear against it.

SOUNDS

  spider-move     played each time the spider climbs, a little higher each time
  ghost           when the ghost appears: one file, or several named
                  ghost 1, ghost 2, ... (one is picked at random)
  thunder         after the lightning: thunder, or thunder 1, thunder 2, ...

SETTINGS

  A theme's settings (where the eyes are, how fast each animation runs, which
  way each sprite faces, ...) are kept in theme.json (and theme.js, the same
  settings for pages opened from disk) in the theme's folder. The Configure
  Theme button in the HD version (or the C key) makes these files for you:

    Eyes              drag a blue box over each eye hole: the eye's centre
                      moves within it. Drag the cross to where the eyes rest.
    Animation         frames per second, square (blocky) or smooth pixels,
                      and for each sprite: a new frame every 1-4 frames
                      ("on ones" ... "on fours"), which way it was drawn
                      facing, and whether the ghost and candy are tinted
    Sounds and Candy  what the theme's files give, with buttons to play them
    Save              Chrome and Edge can save theme.json and theme.js
                      straight into the theme's folder (choose the folder
                      when asked). Other browsers: download both files and
                      put them in the folder yourself.

  Changes show on the pumpkin at once, but last only until the page is
  reloaded unless they are saved. After saving, run make-themes again.

  A theme without eye settings uses base's eye places, scaled to its pumpkin.
