THEMES FOR THE HD VERSION
=========================

The HD version draws the pumpkin, its eyes and the visitors (witch, spider,
ghost, cat, mummy, monster, candy) from pictures, and plays some sounds from
files. A theme is a folder of those files. "base" is the built-in theme, made
from the original C128 graphics and sounds. Your own themes go next to it:

    themes/base/
    themes/My Spooky Theme/

A theme only needs the files it changes: anything missing comes from base.
The "default" folder is a complete example theme (photos, pixel-art sprites,
an animated GIF ghost and sounds); its credits.txt says where each file came
from. It is already in the theme list (themes.js and themes.json), which
make-themes rewrites when you add your own themes.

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
                  candy b.png, ... ; these may have frames too: candy a3.png).
                  5 to 10 pieces fall each time, but no more than there are
                  pictures (unless the candy is tinted; always at least 5)

  Pictures are drawn at the same scale as the theme's background (or the
  base theme's, 1280 pixels wide, if the theme has none), so draw them at
  the size they should appear against it, or set each sprite's size on the
  Configure Theme dialog's Animation tab (for example candy at 35%). The
  pumpkin and the eyes have sizes too, on its Eyes tab.

  Animated GIFs: any picture may be an animated GIF instead, and it plays
  its own animation at its own speed (ghost.gif, for example). Opened
  from disk, the page can only read a GIF's frames from the list
  make-themes writes (it copies GIFs into it), so run make-themes after
  adding or changing one. The eye and spider
  pick their frames by what they're doing, so for those use a sprite sheet
  (an animated GIF there plays as well, but within each of the sheet's
  frames).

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
                      Size: the pumpkin's and the eyes' own sizes, as
                      percentages (the eye boxes and eyes grow with the
                      pumpkin; the eye size is against the pumpkin).
    Animation         frames per second, square (blocky) or smooth pixels,
                      and for each sprite: its size (a percentage of its
                      picture's size), a new frame every 1-4 frames
                      ("on ones" ... "on fours"), which way it was drawn
                      facing, and whether the ghost and candy are tinted
    Cut Out           for a pumpkin picture that isn't already cut out (see
                      CUTTING OUT A PUMPKIN below)
    Sounds and Candy  what the theme's files give, with buttons to play them
    Save              Chrome and Edge can save theme.json and theme.js
                      straight into the theme's folder (choose the folder
                      when asked). Other browsers: download both files and
                      put them in the folder yourself.

  Changes show on the pumpkin at once, but last only until the page is
  reloaded unless they are saved. After saving, run make-themes again.

  A theme without eye settings uses base's eye places, scaled to its pumpkin.

CUTTING OUT A PUMPKIN

  The pumpkin picture should have a clear (transparent) background and clear
  eyes. If yours is a photo or drawing with a background, the Cut Out tab
  can do it without changing the file:

  1. Paint the pumpkin. The picture is shown darkened; paint over the
     pumpkin (stem included) and it brightens. Then press Refine edge: it
     learns the pumpkin's and the background's colours near your painting
     and moves the edge to where they meet.
       Edge search   how far the edge may move from where you painted
       Background / Pumpkin
                     which way to lean where the two look alike
       Smoothing     how smooth the edge is
     Touch up with the brush or eraser and refine again; Undo goes back.
     Gaps inside the pumpkin (its carved holes) are filled in: cut them out
     in step 2.

     Opened from disk, the browser may not let the page read the picture
     to refine the edge. It then asks you to choose the same picture file.

  2. Cut out the eyes. Pick a shape for each eye (rectangle, ellipse,
     triangle or quadrilateral) and drag it, or its corners, over the eye.
     Each eye moves within the smallest box around its shape (unless you
     untick "Eye boxes follow the eye shapes" and set the boxes on the Eyes
     tab). Add more holes for a nose or mouth if you like.

  Save the settings (Save tab). The cut-out is applied each time the theme
  loads. Without a pumpkin-back picture, the theme gets a black one the
  shape of the pumpkin, so the holes show black around the eyes. A
  pumpkin-back picture of the theme's own is cut to the same outline.
  "Download the cut-out picture" saves the result as a PNG, if you'd rather
  use that as pumpkin.png.

  The CutTest folder is an example: a pumpkin picture with a background,
  and a theme.json / theme.js whose cut-out removes the background and
  cuts triangle eyes and a mouth. Choose "Cut-out example" in the HD
  version and open Configure Theme > Cut Out to see how it was made.
